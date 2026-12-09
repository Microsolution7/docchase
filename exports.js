// Automatic export of client files to the bookkeeper's own cloud
// storage, so documents do not stay trapped inside DocChase.
//
// Providers sit behind one small interface (ensureFolder + uploadFile
// over an access token, plus a token-refresh step), and new providers
// are added by dropping another object into `providers` below: a
// Dropbox provider can be added later behind this same interface
// without touching the call sites. Google Drive is the first (and
// currently only) provider implemented.
//
// How it runs:
//   - The bookkeeper connects Drive once from Settings (OAuth 2.0);
//     their refresh token is stored in user_integrations.
//   - Every client upload is then copied to
//     Drive: DocChase/<Client Name>/<Request Title>/<file>
//     and the outcome is recorded on the upload row (export_status /
//     export_detail), shown on the request page.
//   - When a request completes, any uploads that missed export are
//     retried and the request's answers.txt is exported too.
//   - Export is strictly best-effort: every public function here
//     swallows its own errors, because an export problem must never
//     fail the client's upload.
//
// All HTTP goes through the global fetch (Node standard runtime), the
// same pattern as the mailer and storage layers.
const db = require('./db');
const storage = require('./storage');
const { baseUrl } = require('./reminders');

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const ROOT_FOLDER = 'DocChase';

function driveConfigured() {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

function driveRedirectUri() {
  return `${baseUrl()}/settings/drive/callback`;
}

// --- OAuth -----------------------------------------------------------------

function driveAuthUrl(state) {
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID,
    redirect_uri: driveRedirectUri(),
    response_type: 'code',
    scope:
      'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email',
    access_type: 'offline',
    prompt: 'consent',
    state: state || '',
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

async function postToken(params) {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new Error(
      `Google token request failed (${res.status}): ${data.error_description || data.error || 'unknown error'}`
    );
  }
  return data;
}

// Exchange the OAuth callback code for tokens. Returns the refresh
// token (the only credential stored) and the connected account email.
async function exchangeDriveCode(code) {
  const data = await postToken({
    code,
    client_id: process.env.GOOGLE_CLIENT_ID,
    client_secret: process.env.GOOGLE_CLIENT_SECRET,
    redirect_uri: driveRedirectUri(),
    grant_type: 'authorization_code',
  });
  if (!data.refresh_token) {
    throw new Error('Google did not return a refresh token; please try connecting again.');
  }
  let accountEmail = null;
  try {
    const about = await driveApi(data.access_token, '/about?fields=user');
    accountEmail = (about.user && about.user.emailAddress) || null;
  } catch {
    // The email is a display nicety; the connection itself succeeded.
  }
  return { refreshToken: data.refresh_token, accountEmail };
}

async function refreshAccessToken(refreshToken) {
  const data = await postToken({
    client_id: process.env.GOOGLE_CLIENT_ID,
    client_secret: process.env.GOOGLE_CLIENT_SECRET,
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
  });
  return data.access_token;
}

// --- Drive API primitives ----------------------------------------------------

async function driveApi(accessToken, pathAndQuery, options = {}) {
  const res = await fetch(`${DRIVE_API}${pathAndQuery}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(options.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message =
      (data.error && data.error.message) || `Drive API error (${res.status})`;
    throw new Error(message);
  }
  return data;
}

function queryEscape(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

// Find a folder by name under a parent, or create it. With the
// drive.file scope the search only sees folders this app created, so
// find-or-create is idempotent across uploads.
async function ensureFolder(accessToken, name, parentId) {
  const q =
    `name = '${queryEscape(name)}' and mimeType = 'application/vnd.google-apps.folder'` +
    ` and '${parentId}' in parents and trashed = false`;
  const found = await driveApi(
    accessToken,
    `/files?q=${encodeURIComponent(q)}&fields=${encodeURIComponent('files(id,name)')}`
  );
  if (found.files && found.files.length) return found.files[0].id;
  const created = await driveApi(accessToken, '/files', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name,
      mimeType: 'application/vnd.google-apps.folder',
      parents: [parentId],
    }),
  });
  return created.id;
}

async function uploadToDrive(accessToken, { folderId, name, data, contentType }) {
  const boundary = `docchase-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e9)}`;
  const metadata = JSON.stringify({ name, parents: [folderId] });
  const head = Buffer.from(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
      `--${boundary}\r\nContent-Type: ${contentType || 'application/octet-stream'}\r\n\r\n`,
    'utf8'
  );
  const tail = Buffer.from(`\r\n--${boundary}--`, 'utf8');
  const body = Buffer.concat([head, Buffer.isBuffer(data) ? data : Buffer.from(data), tail]);
  const res = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });
  const result = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message =
      (result.error && result.error.message) || `Drive upload failed (${res.status})`;
    throw new Error(message);
  }
  return result; // { id, name, ... }
}

// The Google Drive provider, behind the shared provider shape:
// accessTokenFor(integration) + ensureFolderPath(token, segments) +
// uploadFile(token, {...}). A future Dropbox provider implements the
// same three functions.
const googleDriveProvider = {
  key: 'google_drive',
  label: 'Google Drive',
  async accessTokenFor(integration) {
    return refreshAccessToken(integration.refresh_token);
  },
  async ensureFolderPath(accessToken, segments) {
    let parentId = 'root';
    for (const segment of segments) {
      parentId = await ensureFolder(accessToken, segment, parentId);
    }
    return parentId;
  },
  async uploadFile(accessToken, file) {
    return uploadToDrive(accessToken, file);
  },
};

const providers = { google_drive: googleDriveProvider };

// --- high-level export operations -------------------------------------------

async function getConnection(userId) {
  if (!driveConfigured()) return null;
  const integration = await db.getIntegration(userId, googleDriveProvider.key);
  if (!integration || !integration.refresh_token) return null;
  return { provider: googleDriveProvider, integration };
}

function folderSegments(client, request) {
  return [ROOT_FOLDER, client.name, request.title];
}

// Copy one stored upload to the bookkeeper's Drive and record the
// outcome on the upload row. `data` is the file bytes when the caller
// has them in hand (the upload route); otherwise they are read back
// through the storage layer. Returns an outcome string, or null when
// Drive is not connected (nothing to record). Never throws.
async function exportUpload({ user, client, request, upload, data }) {
  try {
    const conn = await getConnection(user.id);
    if (!conn) return null;
    const accessToken = await conn.provider.accessTokenFor(conn.integration);
    const folderId = await conn.provider.ensureFolderPath(
      accessToken,
      folderSegments(client, request)
    );
    const bytes = data || (await storage.readUploadBytes(upload));
    const saved = await conn.provider.uploadFile(accessToken, {
      folderId,
      name: upload.original_name,
      data: bytes,
      contentType: upload.content_type,
    });
    await db.updateUploadExport(upload.id, 'exported', saved.id || 'ok');
    return 'exported';
  } catch (err) {
    try {
      await db.updateUploadExport(upload.id, 'failed', err.message.slice(0, 300));
    } catch {
      // Recording the failure failed too; the outcome is still 'failed'.
    }
    console.error('drive export failed:', err.message);
    return 'failed';
  }
}

// Plain-text rendering of a request's questions and answers, exported
// to Drive on completion and bundled into the ZIP download.
function buildAnswersText({ request, client, items }) {
  const questions = (items || []).filter((i) => i.item_type === 'question');
  const lines = [
    `Answers for "${request.title}"`,
    `Client: ${client ? client.name : ''}`,
    '',
  ];
  for (const item of questions) {
    lines.push(`Q: ${item.label}`);
    lines.push(`A: ${item.answer ? item.answer : '(no answer yet)'}`);
    lines.push('');
  }
  return lines.join('\n');
}

// On request completion: export answers.txt (when the request has
// question items) and retry any uploads that never made it to Drive.
// Never throws.
async function exportCompletion({ user, client, request, items }) {
  try {
    const conn = await getConnection(user.id);
    if (!conn) return null;
    const uploads = await db.listUploadsByRequest(request.id);
    for (const upload of uploads) {
      if (upload.export_status !== 'exported') {
        await exportUpload({ user, client, request, upload });
      }
    }
    const questions = (items || []).filter((i) => i.item_type === 'question');
    if (questions.length) {
      const accessToken = await conn.provider.accessTokenFor(conn.integration);
      const folderId = await conn.provider.ensureFolderPath(
        accessToken,
        folderSegments(client, request)
      );
      await conn.provider.uploadFile(accessToken, {
        folderId,
        name: 'answers.txt',
        data: Buffer.from(buildAnswersText({ request, client, items }), 'utf8'),
        contentType: 'text/plain',
      });
    }
    return 'done';
  } catch (err) {
    console.error('completion export failed:', err.message);
    return 'failed';
  }
}

module.exports = {
  driveConfigured,
  driveRedirectUri,
  driveAuthUrl,
  exchangeDriveCode,
  getConnection,
  exportUpload,
  exportCompletion,
  buildAnswersText,
  providers,
  googleDriveProvider,
};
