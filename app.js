// DocChase request handler. Node.js standard library only.
// server.js creates the HTTP server and starts the reminder worker;
// this module holds all routing.
const fs = require('node:fs');
const nodePath = require('node:path');
const db = require('./db');
const auth = require('./auth');
const views = require('./views');
const paddle = require('./paddle');
const reminders = require('./reminders');
const storage = require('./storage');
const notifications = require('./notifications');
const driveExports = require('./exports');
const { parseMultipart } = require('./multipart');
const { createZip } = require('./zip');
const config = require('./config');

const MAX_BODY = 1024 * 1024; // 1 MB for urlencoded bodies
const MAX_MULTIPART_BODY = 32 * 1024 * 1024; // room for phone photos
const MAX_FILE_BYTES = 15 * 1024 * 1024; // per uploaded file
const BLOCKED_EXTS = new Set(['.exe', '.sh', '.bat', '.js', '.php', '.html', '.htm']);

const UPLOADS_DIR = nodePath.join(db.DATA_DIR, 'uploads');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

// Database boot (schema + built-in templates) is async on the Neon
// backend; the first request waits for it, later requests reuse it.
const ready = db.init();
ready.catch(() => {});

// --- tiny helpers -----------------------------------------------------------

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', ...headers });
  res.end(body);
}

function sendBuffer(res, status, buffer, headers = {}) {
  res.writeHead(status, headers);
  res.end(buffer);
}

function redirect(res, location, headers = {}) {
  res.writeHead(303, { Location: location, ...headers });
  res.end();
}

function readBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readForm(req) {
  const raw = (await readBody(req, MAX_BODY)).toString('utf8');
  return Object.fromEntries(new URLSearchParams(raw));
}

function cleanFilename(name) {
  const base = String(name || 'file').split(/[\\/]/).pop();
  const cleaned = base.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^\.+/, '');
  return cleaned || 'file';
}

function slug(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'item';
}

async function uploadsByItem(requestId) {
  const uploads = await db.listUploadsByRequest(requestId);
  const map = {};
  for (const u of uploads) {
    (map[u.item_id] = map[u.item_id] || []).push(u);
  }
  return map;
}

// --- public pages -------------------------------------------------------------

async function handleLanding(req, res) {
  send(res, 200, views.landingPage());
}

async function handlePricing(req, res) {
  send(res, 200, views.pricingPage());
}

async function handleSignup(req, res) {
  if (req.method === 'GET') return send(res, 200, views.signupPage());
  const form = await readForm(req);
  const email = String(form.email || '').trim().toLowerCase();
  const password = String(form.password || '');
  const firmName = String(form.firm_name || '').trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return send(res, 400, views.signupPage('Please enter a valid email address.'));
  }
  if (password.length < 8) {
    return send(res, 400, views.signupPage('Password must be at least 8 characters.'));
  }
  if (await db.findUserByEmail(email)) {
    return send(res, 400, views.signupPage('An account with this email already exists. Log in instead.'));
  }
  const userId = await db.insertUser(email, auth.hashPassword(password), db.now());
  if (firmName) await db.updateFirmName(userId, firmName);
  const token = await auth.createSession(userId);
  redirect(res, '/dashboard', { 'Set-Cookie': auth.sessionCookie(token) });
}

async function handleLogin(req, res) {
  if (req.method === 'GET') return send(res, 200, views.loginPage());
  const form = await readForm(req);
  const email = String(form.email || '').trim().toLowerCase();
  const user = await db.findUserByEmail(email);
  if (!user || !auth.verifyPassword(String(form.password || ''), user.password_hash)) {
    return send(res, 401, views.loginPage('Email or password is not correct.'));
  }
  const token = await auth.createSession(user.id);
  redirect(res, '/dashboard', { 'Set-Cookie': auth.sessionCookie(token) });
}

async function handleLogout(req, res) {
  const cookie = req.headers.cookie || '';
  const match = cookie.match(/(?:^|;\s*)sid=([a-f0-9]{64})/);
  if (match) await db.deleteSession(match[1]);
  redirect(res, '/', { 'Set-Cookie': auth.clearSessionCookie() });
}

// --- client upload page (no login) ----------------------------------------------

async function loadPublicRequest(token) {
  const request = await db.findRequestByToken(token);
  if (!request) return null;
  const client = await db.findClientById(request.client_id);
  const user = await db.findUserById(request.user_id);
  const items = await db.listItemsByRequest(request.id);
  const byItem = await uploadsByItem(request.id);
  return { request, client, user, items, byItem };
}

async function handleUploadPage(req, res, token, query) {
  const data = await loadPublicRequest(token);
  if (!data) {
    return send(res, 404, views.messagePage({
      title: 'Not found',
      heading: 'This link is not valid',
      text: 'Please check the link your bookkeeper sent you, or ask them to send it again.',
    }));
  }
  send(res, 200, views.uploadPage({
    request: data.request,
    client: data.client,
    firmName: (data.user && data.user.firm_name) || config.PRODUCT_NAME,
    items: data.items,
    uploadsByItem: data.byItem,
    flash: query.get('flash') || '',
    branding: {
      logoUrl: reminders.logoUrlFor(data.user),
      accentColor: data.user && data.user.accent_color,
    },
  }));
}

async function handleUploadSubmit(req, res, token, itemId) {
  const data = await loadPublicRequest(token);
  if (!data) return send(res, 404, 'Not found');
  const item = data.items.find((i) => i.id === Number(itemId));
  if (!item) return redirect(res, `/u/${token}`);
  if (item.item_type === 'question') return redirect(res, `/u/${token}`);

  const raw = await readBody(req, MAX_MULTIPART_BODY);
  const { files } = parseMultipart(raw, req.headers['content-type']);
  const file = files.find((f) => f.fieldName === 'file') || files[0];
  const back = (msg) => redirect(res, `/u/${token}?flash=${encodeURIComponent(msg)}`);
  if (!file) return back('No file was received. Please choose a file and try again.');
  if (file.data.length > MAX_FILE_BYTES) return back('That file is too large (15 MB max). Please try a smaller file.');
  const originalName = cleanFilename(file.filename);
  const ext = nodePath.extname(originalName).toLowerCase();
  if (BLOCKED_EXTS.has(ext)) return back('That file type is not allowed. Please upload a photo or a PDF.');

  // Persist the bytes through the storage layer: Vercel Blob when
  // BLOB_READ_WRITE_TOKEN is set (permanent cloud storage), local disk
  // otherwise. A storage failure is the one error that fails the
  // upload, since without the bytes there is nothing to record.
  const storedName = `${item.id}-${Date.now()}-${originalName}`;
  let stored;
  try {
    stored = await storage.storeUpload({
      userId: data.request.user_id,
      clientId: data.request.client_id,
      requestId: data.request.id,
      storedName,
      data: file.data,
      contentType: file.contentType,
    });
  } catch (err) {
    console.error('upload storage failed:', err.message);
    return back('Sorry, that upload could not be saved. Please try again.');
  }

  const uploadId = await db.insertUpload({
    requestId: data.request.id,
    itemId: item.id,
    originalName,
    storedName,
    relPath: stored.relPath,
    blobUrl: stored.blobUrl,
    blobPathname: stored.blobPathname,
    size: file.data.length,
    contentType: file.contentType,
  });
  await db.updateItemStatus(item.id, 'uploaded', null);
  const wasComplete = data.request.status === 'complete';
  const newStatus = await db.refreshRequestStatus(data.request.id);

  // Tell the bookkeeper. Notifications are best-effort by design (they
  // queue to the outbox when no mail provider is configured) and are
  // wrapped so they can never fail the client's upload. The completion
  // email fires only on the transition into "complete".
  try {
    await notifications.notifyUpload({
      user: data.user,
      client: data.client,
      request: data.request,
      item,
      fileName: originalName,
    });
    if (!wasComplete && newStatus === 'complete') {
      await notifications.notifyRequestComplete({
        user: data.user,
        client: data.client,
        request: data.request,
      });
    }
  } catch (err) {
    console.error('upload notification failed:', err.message);
  }

  // Copy the file to the bookkeeper's Google Drive when connected, and
  // on completion export anything missed plus the answers file. The
  // exports module records its own status and never throws, so an
  // export problem can never fail the client's upload.
  const uploadRow = await db.findUploadById(uploadId);
  if (uploadRow) {
    await driveExports.exportUpload({
      user: data.user,
      client: data.client,
      request: data.request,
      upload: uploadRow,
      data: file.data,
    });
  }
  if (!wasComplete && newStatus === 'complete') {
    await driveExports.exportCompletion({
      user: data.user,
      client: data.client,
      request: data.request,
      items: await db.listItemsByRequest(data.request.id),
    });
  }
  return back(`Received: ${originalName}. Thank you!`);
}

// The client types an answer to a question item on the same no-login
// page. Answers count toward completion exactly like uploads.
async function handleAnswerSubmit(req, res, token, itemId) {
  const data = await loadPublicRequest(token);
  if (!data) return send(res, 404, 'Not found');
  const item = data.items.find((i) => i.id === Number(itemId));
  const back = (msg) => redirect(res, `/u/${token}?flash=${encodeURIComponent(msg)}`);
  if (!item || item.item_type !== 'question') return redirect(res, `/u/${token}`);
  if (item.status === 'accepted') return back('That one is already accepted. Thank you!');

  const form = await readForm(req);
  const answer = String(form.answer || '').trim();
  if (!answer) return back('Please type an answer first.');
  if (answer.length > 5000) return back('That answer is too long. Please shorten it a little.');

  await db.answerItem(item.id, answer);
  const wasComplete = data.request.status === 'complete';
  const newStatus = await db.refreshRequestStatus(data.request.id);
  if (!wasComplete && newStatus === 'complete') {
    try {
      await notifications.notifyRequestComplete({
        user: data.user,
        client: data.client,
        request: data.request,
      });
    } catch (err) {
      console.error('completion notification failed:', err.message);
    }
    await driveExports.exportCompletion({
      user: data.user,
      client: data.client,
      request: data.request,
      items: await db.listItemsByRequest(data.request.id),
    });
  }
  return back('Answer saved. Thank you!');
}

// --- bookkeeper area ---------------------------------------------------------------

async function handleDashboard(req, res, user, query) {
  const filter = ['open', 'complete'].includes(query.get('status')) ? query.get('status') : 'all';
  const requests = await db.listRequestsByUser(user.id, filter);
  const rows = [];
  for (const request of requests) {
    rows.push({
      request,
      client: await db.findClientById(request.client_id),
      items: await db.listItemsByRequest(request.id),
    });
  }
  send(res, 200, views.dashboardPage({ user, rows, filter }));
}

async function handleClients(req, res, user, query) {
  if (req.method === 'POST') {
    const form = await readForm(req);
    const name = String(form.name || '').trim();
    if (!name) {
      const clients = await db.listClientsByUser(user.id);
      return send(res, 400, views.clientsPage({ user, clients, error: 'Client name is required.' }));
    }
    const count = await db.countClientsByUser(user.id);
    if (user.plan !== 'pro' && count >= config.FREE_CLIENT_LIMIT) {
      const clients = await db.listClientsByUser(user.id);
      return send(res, 403, views.clientsPage({
        user,
        clients,
        error: `The Free plan is limited to ${config.FREE_CLIENT_LIMIT} clients. Upgrade to Pro for unlimited clients.`,
      }));
    }
    await db.insertClient(
      user.id,
      name,
      String(form.email || '').trim(),
      String(form.whatsapp || '').trim()
    );
    return redirect(res, '/clients');
  }
  const clients = await db.listClientsByUser(user.id);
  send(res, 200, views.clientsPage({ user, clients, notice: query.get('notice') || '' }));
}

async function handleClientDelete(req, res, user, clientId) {
  await db.deleteClient(Number(clientId), user.id);
  redirect(res, '/clients');
}

// One template item per line. Plain lines are file uploads; "Q: ..."
// is a question with a short typed answer; "QL: ..." is a question
// with a long answer box.
function parseTemplateItems(raw) {
  return String(raw || '')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((line) => {
      const long = /^QL:\s*(.+)$/i.exec(line);
      if (long) return { label: long[1].trim(), itemType: 'question', answerKind: 'long' };
      const short = /^Q:\s*(.+)$/i.exec(line);
      if (short) return { label: short[1].trim(), itemType: 'question', answerKind: 'short' };
      return { label: line, itemType: 'file', answerKind: null };
    })
    .filter((i) => i.label);
}

async function handleTemplates(req, res, user) {
  if (req.method === 'POST') {
    const form = await readForm(req);
    const name = String(form.name || '').trim();
    const items = parseTemplateItems(form.items);
    if (name && items.length) {
      await db.insertTemplate(user.id, name, items);
    }
    return redirect(res, '/templates');
  }
  const templates = await db.listTemplatesForUser(user.id);
  const withItems = [];
  for (const template of templates) {
    withItems.push({ template, items: await db.listTemplateItems(template.id) });
  }
  send(res, 200, views.templatesPage({ user, templates: withItems }));
}

async function handleTemplateDelete(req, res, user, templateId) {
  await db.deleteTemplate(Number(templateId), user.id);
  redirect(res, '/templates');
}

async function handleNewRequest(req, res, user, query) {
  const clients = await db.listClientsByUser(user.id);
  const templates = await db.listTemplatesForUser(user.id);
  send(res, 200, views.newRequestPage({
    user,
    clients,
    templates,
    preselect: {
      clientId: Number(query.get('client_id')) || null,
      templateId: Number(query.get('template_id')) || null,
    },
    error: query.get('error') || '',
  }));
}

async function handleCreateRequest(req, res, user) {
  const form = await readForm(req);
  const client = await db.findClientById(Number(form.client_id));
  const template = await db.findTemplateById(Number(form.template_id));
  if (!client || client.user_id !== user.id || !template ||
      !(template.is_builtin || template.user_id === user.id)) {
    return redirect(res, '/requests/new?error=' + encodeURIComponent('Please pick a client and a template.'));
  }
  const templateItems = await db.listTemplateItems(template.id);
  if (!templateItems.length) {
    return redirect(res, '/requests/new?error=' + encodeURIComponent('That template has no items.'));
  }
  let schedule;
  try {
    schedule = reminders.parseSchedule(form.reminder_preset, form.reminder_custom);
  } catch (err) {
    return redirect(res, '/requests/new?error=' + encodeURIComponent(err.message));
  }
  const title =
    String(form.title || '').trim() ||
    `${template.name} — ${reminders.monthLabel(db.now())}`;
  const request = await reminders.createRequest({
    userId: user.id,
    client,
    templateId: template.id,
    items: templateItems.map((i) => ({
      label: i.label,
      itemType: i.item_type || 'file',
      answerKind: i.answer_kind || null,
    })),
    title,
    recurring: form.recurring === '1',
    dueDate: reminders.cleanDueDate(form.due_date),
    reminderDays: schedule.days,
    reminderPreset: schedule.preset,
  });
  // Fire the day-0 messages right now, in this same cycle: the email is
  // attempted through the mailer and WhatsApp through the whatsapp
  // module (sent for real when a provider is configured, queued to the
  // outbox otherwise). This cannot wait for the local worker: on
  // serverless hosts there is no long-running process to tick. Dispatch
  // never throws and its outcome lives on the reminder rows, so a
  // delivery problem can never fail the creation itself.
  await reminders.dispatchInitialReminders(request.id);
  redirect(res, `/requests/${request.id}?notice=` + encodeURIComponent('Request created. The first message is on its way and reminders are scheduled.'));
}

async function loadOwnedRequest(user, requestId) {
  const request = await db.findRequestById(Number(requestId));
  if (!request || request.user_id !== user.id) return null;
  return request;
}

async function handleRequestDetail(req, res, user, requestId, query) {
  const request = await loadOwnedRequest(user, requestId);
  if (!request) {
    return send(res, 404, views.messagePage({
      title: 'Not found', heading: 'Request not found', text: 'This request does not exist.', user,
    }));
  }
  const client = await db.findClientById(request.client_id);
  const items = await db.listItemsByRequest(request.id);
  const byItem = await uploadsByItem(request.id);
  const reminderRows = await db.listRemindersByRequest(request.id);
  // The upload link is relative in the page unless PUBLIC_BASE_URL is set;
  // the reminder engine uses the same base for emailed links.
  const link = `${reminders.uploadLink(request)}`;
  send(res, 200, views.requestDetailPage({
    user, request, client, items, uploadsByItem: byItem, reminders: reminderRows,
    link, notice: query.get('notice') || '',
  }));
}

async function handleItemReview(req, res, user, requestId, itemId, action) {
  const request = await loadOwnedRequest(user, requestId);
  if (!request) return send(res, 404, 'Not found');
  const item = await db.findItemById(Number(itemId));
  if (!item || item.request_id !== request.id) return redirect(res, `/requests/${request.id}`);
  if (action === 'accept') {
    await db.updateItemStatus(item.id, 'accepted', null);
  } else {
    const form = await readForm(req);
    const note = String(form.note || '').trim() || 'Please upload this document again.';
    await db.updateItemStatus(item.id, 'sent_back', note);
  }
  await db.refreshRequestStatus(request.id);
  redirect(res, `/requests/${request.id}`);
}

async function handleDownload(req, res, user, requestId, uploadId) {
  const request = await loadOwnedRequest(user, requestId);
  if (!request) return send(res, 404, 'Not found');
  const upload = await db.findUploadById(Number(uploadId));
  if (!upload || upload.request_id !== request.id) return send(res, 404, 'Not found');
  // Bytes come from Blob when the record has a blob URL, from disk
  // otherwise (older local records keep working).
  let data;
  try {
    data = await storage.readUploadBytes(upload);
  } catch {
    return send(res, 404, 'File is missing on the server.');
  }
  sendBuffer(res, 200, data, {
    'Content-Type': upload.content_type || 'application/octet-stream',
    'Content-Disposition': `attachment; filename="${upload.original_name.replace(/"/g, '')}"`,
    'Content-Length': data.length,
  });
}

async function handleZip(req, res, user, requestId) {
  const request = await loadOwnedRequest(user, requestId);
  if (!request) return send(res, 404, 'Not found');
  const client = await db.findClientById(request.client_id);
  const items = await db.listItemsByRequest(request.id);
  const itemById = new Map(items.map((i) => [i.id, i]));
  const uploads = await db.listUploadsByRequest(request.id);
  const usedNames = new Set();
  const files = [];
  for (const upload of uploads) {
    let bytes;
    try {
      bytes = await storage.readUploadBytes(upload);
    } catch {
      continue; // bytes unavailable (deleted locally / provider error): skip, as before
    }
    const item = itemById.get(upload.item_id);
    let name = `${slug(client ? client.name : 'client')}/${slug(item ? item.label : 'document')}/${upload.original_name}`;
    let n = 2;
    const base = name;
    while (usedNames.has(name)) {
      const ext = nodePath.extname(base);
      name = `${base.slice(0, base.length - ext.length)} (${n++})${ext}`;
    }
    usedNames.add(name);
    files.push({ name, data: bytes, mtime: new Date(upload.uploaded_at) });
  }
  // Questions travel with the files as one plain-text answers file.
  if (items.some((i) => i.item_type === 'question')) {
    const text = driveExports.buildAnswersText({ request, client, items });
    files.push({
      name: `${slug(client ? client.name : 'client')}/answers.txt`,
      data: Buffer.from(text, 'utf8'),
      mtime: new Date(),
    });
  }
  const zip = createZip(files);
  sendBuffer(res, 200, zip, {
    'Content-Type': 'application/zip',
    'Content-Disposition': `attachment; filename="${slug(request.title)}.zip"`,
    'Content-Length': zip.length,
  });
}

async function handleRequestDueDate(req, res, user, requestId) {
  const request = await loadOwnedRequest(user, requestId);
  if (!request) return send(res, 404, 'Not found');
  const form = await readForm(req);
  await db.updateRequestDueDate(request.id, reminders.cleanDueDate(form.due_date));
  redirect(res, `/requests/${request.id}?notice=` + encodeURIComponent('Due date saved.'));
}

async function handleRequestDelete(req, res, user, requestId) {
  const request = await loadOwnedRequest(user, requestId);
  if (request) {
    // Remove the stored bytes per upload (Blob objects via the API,
    // disk files directly), then any leftover local directory, then
    // the database rows. Storage cleanup is best-effort.
    const uploads = await db.listUploadsByRequest(request.id);
    for (const upload of uploads) {
      await storage.deleteUpload(upload);
    }
    const dir = nodePath.join(UPLOADS_DIR, String(user.id), String(request.client_id), String(request.id));
    fs.rmSync(dir, { recursive: true, force: true });
    await db.deleteRequest(request.id, user.id);
  }
  redirect(res, '/dashboard');
}

const LOGO_MAX_BYTES = 2 * 1024 * 1024;
const LOGO_EXTS = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
};

async function driveStateFor(user) {
  if (!driveExports.driveConfigured()) {
    return { configured: false, connected: false, accountEmail: null };
  }
  const row = await db.getIntegration(user.id, 'google_drive');
  return {
    configured: true,
    connected: Boolean(row && row.refresh_token),
    accountEmail: row ? row.account_email : null,
  };
}

async function renderSettings(res, user, { saved = false, error = '' } = {}) {
  const fresh = (await db.findUserById(user.id)) || user;
  send(
    res,
    error ? 400 : 200,
    views.settingsPage({ user: fresh, saved, error, drive: await driveStateFor(fresh) })
  );
}

async function handleSettings(req, res, user) {
  if (req.method !== 'POST') return renderSettings(res, user);

  // The settings form is multipart (it carries the logo file).
  let fields = {};
  let files = [];
  const contentType = req.headers['content-type'] || '';
  if (contentType.includes('multipart/form-data')) {
    const raw = await readBody(req, MAX_MULTIPART_BODY);
    ({ fields, files } = parseMultipart(raw, contentType));
  } else {
    fields = await readForm(req);
  }

  const firmName = String(fields.firm_name || '').trim() || null;
  const accentRaw = String(fields.accent_color || '').trim();
  if (accentRaw && !/^#[0-9a-fA-F]{6}$/.test(accentRaw)) {
    return renderSettings(res, user, {
      error: 'Accent colour must be a hex colour like #2f5cff.',
    });
  }

  const logoFile = files.find((f) => f.fieldName === 'logo' && f.filename);
  let logoStored = null;
  let logoContentType = null;
  if (logoFile) {
    const originalName = cleanFilename(logoFile.filename);
    const ext = nodePath.extname(originalName).toLowerCase();
    if (!LOGO_EXTS[ext]) {
      return renderSettings(res, user, {
        error: 'Logo must be a PNG, JPG, SVG or WebP image.',
      });
    }
    if (logoFile.data.length > LOGO_MAX_BYTES) {
      return renderSettings(res, user, { error: 'Logo is too large (2 MB max).' });
    }
    logoContentType = LOGO_EXTS[ext];
    try {
      logoStored = await storage.storeUpload({
        userId: user.id,
        clientId: 'brand',
        requestId: 'logo',
        storedName: `logo-${Date.now()}${ext}`,
        data: logoFile.data,
        contentType: logoContentType,
      });
    } catch (err) {
      console.error('logo storage failed:', err.message);
      return renderSettings(res, user, { error: 'The logo could not be saved. Please try again.' });
    }
  }

  await db.updateFirmName(user.id, firmName);
  if (accentRaw) await db.updateAccentColor(user.id, accentRaw.toLowerCase());
  if (logoStored) {
    // Best-effort cleanup of the previous logo's bytes.
    if (user.logo_rel_path || user.logo_blob_url) {
      await storage.deleteUpload({
        blob_url: user.logo_blob_url,
        rel_path: user.logo_rel_path,
      });
    }
    await db.updateUserLogo(user.id, {
      relPath: logoStored.relPath,
      blobUrl: logoStored.blobUrl,
      blobPathname: logoStored.blobPathname,
      contentType: logoContentType,
    });
  }
  return renderSettings(res, user, { saved: true });
}

// Public logo file for a firm (used by client pages and emails, which
// have no session). Only ever serves the owner's own uploaded logo.
async function handleBrandLogo(req, res, userId) {
  const owner = await db.findUserById(Number(userId));
  if (!owner || !owner.logo_rel_path) {
    res.writeHead(404);
    return res.end();
  }
  let data;
  try {
    data = await storage.readUploadBytes({
      blob_url: owner.logo_blob_url,
      rel_path: owner.logo_rel_path,
    });
  } catch {
    res.writeHead(404);
    return res.end();
  }
  sendBuffer(res, 200, data, {
    'Content-Type': owner.logo_content_type || 'application/octet-stream',
    'Content-Length': data.length,
    'Cache-Control': 'public, max-age=300',
  });
}

// --- Google Drive connection (OAuth) -------------------------------------

async function handleDriveConnect(req, res, user) {
  if (!driveExports.driveConfigured()) return redirect(res, '/settings');
  const state = db.newToken();
  redirect(res, driveExports.driveAuthUrl(state), {
    'Set-Cookie': `drive_state=${state}; HttpOnly; Path=/; SameSite=Lax; Max-Age=600`,
  });
}

async function handleDriveCallback(req, res, user, query) {
  const cookie = req.headers.cookie || '';
  const match = cookie.match(/(?:^|;\s*)drive_state=([a-f0-9]+)/);
  const clearCookie = 'drive_state=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0';
  try {
    if (!query.get('code') || !match || query.get('state') !== match[1]) {
      throw new Error('Drive connection could not be verified. Please try again.');
    }
    const { refreshToken, accountEmail } = await driveExports.exchangeDriveCode(query.get('code'));
    await db.upsertIntegration(user.id, 'google_drive', { refreshToken, accountEmail });
  } catch (err) {
    console.error('drive connect failed:', err.message);
    return redirect(res, '/settings', { 'Set-Cookie': clearCookie });
  }
  redirect(res, '/settings', { 'Set-Cookie': clearCookie });
}

async function handleDriveDisconnect(req, res, user) {
  await db.deleteIntegration(user.id, 'google_drive');
  redirect(res, '/settings');
}

async function handleBilling(req, res, user) {
  send(res, 200, views.billingPage({ user, checkout: paddle.checkoutForClient() }));
}

// --- Reminder cron endpoint --------------------------------------------------
//
// Serverless hosts have no long-running process, so no worker ticks
// there. An external scheduler (Vercel Cron, see vercel.json in the
// deploy copy) calls this endpoint instead; it runs exactly the shared
// processing the local worker uses: monthly recurrences first (so a
// freshly spawned request's day-0 messages are due in the same run),
// then every due reminder. When CRON_SECRET is set, callers must
// present it as an "Authorization: Bearer <secret>" header (what Vercel
// Cron sends automatically) or a ?key= parameter. When it is not set
// (local/dev) the endpoint still runs, but logs a warning.
async function handleCronReminders(req, res, query) {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const authz = req.headers.authorization || '';
    const provided = authz.startsWith('Bearer ') ? authz.slice('Bearer '.length) : query.get('key');
    if (provided !== secret) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: false, error: 'unauthorized' }));
    }
  } else {
    console.warn('cron-reminders: CRON_SECRET is not set, endpoint is unauthenticated (dev mode)');
  }
  const recurring = await reminders.processRecurring();
  const summary = await reminders.processDueReminders();
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ ok: true, ...summary, recurringSpawned: recurring.spawned }));
}

// --- Paddle webhook ---------------------------------------------------------------

async function handlePaddleWebhook(req, res) {
  if (!paddle.webhookConfigured()) {
    res.writeHead(503, { 'Content-Type': 'text/plain' });
    return res.end('Paddle webhook is not configured');
  }
  const raw = (await readBody(req, MAX_BODY)).toString('utf8');
  if (!paddle.verifyWebhookSignature(raw, req.headers['paddle-signature'])) {
    res.writeHead(400, { 'Content-Type': 'text/plain' });
    return res.end('Invalid signature');
  }
  let event;
  try {
    event = JSON.parse(raw);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain' });
    return res.end('Invalid JSON');
  }
  await paddle.applyWebhookEvent(event);
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('ok');
}

// --- router -------------------------------------------------------------------------

async function handleRequest(req, res) {
  try {
    await ready;
    const url = new URL(req.url, 'http://localhost');
    const path = url.pathname;
    const method = req.method;

    if (path === '/favicon.ico') {
      res.writeHead(204);
      return res.end();
    }
    if (path === '/' && method === 'GET') return handleLanding(req, res);
    if (path === '/pricing' && method === 'GET') return handlePricing(req, res);
    if (path === '/signup' && (method === 'GET' || method === 'POST')) return handleSignup(req, res);
    if (path === '/login' && (method === 'GET' || method === 'POST')) return handleLogin(req, res);
    if (path === '/logout' && method === 'POST') return handleLogout(req, res);
    if (path === '/webhooks/paddle' && method === 'POST') return handlePaddleWebhook(req, res);
    if (path === '/api/cron-reminders' && (method === 'GET' || method === 'POST')) {
      return handleCronReminders(req, res, url.searchParams);
    }

    let m;
    if ((m = path.match(/^\/brand\/logo\/(\d+)$/)) && method === 'GET') {
      return handleBrandLogo(req, res, m[1]);
    }
    if ((m = path.match(/^\/u\/([a-f0-9]+)$/)) && method === 'GET') {
      return handleUploadPage(req, res, m[1], url.searchParams);
    }
    if ((m = path.match(/^\/u\/([a-f0-9]+)\/upload\/(\d+)$/)) && method === 'POST') {
      return handleUploadSubmit(req, res, m[1], m[2]);
    }
    if ((m = path.match(/^\/u\/([a-f0-9]+)\/answer\/(\d+)$/)) && method === 'POST') {
      return handleAnswerSubmit(req, res, m[1], m[2]);
    }

    // Everything below requires a signed-in bookkeeper.
    const user = await auth.userFromRequest(req);
    if (!user) return redirect(res, '/login');

    if (path === '/dashboard' && method === 'GET') return handleDashboard(req, res, user, url.searchParams);
    if (path === '/clients' && (method === 'GET' || method === 'POST')) return handleClients(req, res, user, url.searchParams);
    if ((m = path.match(/^\/clients\/(\d+)\/delete$/)) && method === 'POST') return handleClientDelete(req, res, user, m[1]);
    if (path === '/templates' && (method === 'GET' || method === 'POST')) return handleTemplates(req, res, user);
    if ((m = path.match(/^\/templates\/(\d+)\/delete$/)) && method === 'POST') return handleTemplateDelete(req, res, user, m[1]);
    if (path === '/requests/new' && method === 'GET') return handleNewRequest(req, res, user, url.searchParams);
    if (path === '/requests' && method === 'POST') return handleCreateRequest(req, res, user);
    if ((m = path.match(/^\/requests\/(\d+)$/)) && method === 'GET') return handleRequestDetail(req, res, user, m[1], url.searchParams);
    if ((m = path.match(/^\/requests\/(\d+)\/items\/(\d+)\/(accept|sendback)$/)) && method === 'POST') {
      return handleItemReview(req, res, user, m[1], m[2], m[3]);
    }
    if ((m = path.match(/^\/requests\/(\d+)\/download\/(\d+)$/)) && method === 'GET') {
      return handleDownload(req, res, user, m[1], m[2]);
    }
    if ((m = path.match(/^\/requests\/(\d+)\/zip$/)) && method === 'GET') return handleZip(req, res, user, m[1]);
    if ((m = path.match(/^\/requests\/(\d+)\/duedate$/)) && method === 'POST') {
      return handleRequestDueDate(req, res, user, m[1]);
    }
    if ((m = path.match(/^\/requests\/(\d+)\/delete$/)) && method === 'POST') return handleRequestDelete(req, res, user, m[1]);
    if (path === '/settings' && (method === 'GET' || method === 'POST')) return handleSettings(req, res, user);
    if (path === '/settings/drive/connect' && method === 'GET') return handleDriveConnect(req, res, user);
    if (path === '/settings/drive/callback' && method === 'GET') {
      return handleDriveCallback(req, res, user, url.searchParams);
    }
    if (path === '/settings/drive/disconnect' && method === 'POST') return handleDriveDisconnect(req, res, user);
    if (path === '/billing' && method === 'GET') return handleBilling(req, res, user);

    send(res, 404, views.messagePage({
      title: 'Not found', heading: 'Page not found', text: 'That page does not exist.', user,
    }));
  } catch (err) {
    console.error('request failed:', err);
    if (!res.headersSent) {
      send(res, 500, views.messagePage({
        title: 'Error', heading: 'Something went wrong', text: 'Please try again in a moment.',
      }));
    } else {
      res.end();
    }
  }
}

module.exports = { handleRequest };
