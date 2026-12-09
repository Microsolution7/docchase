// Storage layer for uploaded client files. Two backends, chosen purely
// by environment:
//
//   - BLOB_READ_WRITE_TOKEN set -> Vercel Blob (permanent cloud
//     storage) through its REST API, using only Node's standard library
//     (global fetch). The app stays zero-dependency.
//   - Token not set -> local disk under DATA_DIR/uploads, exactly the
//     behaviour the app has always had, so local development and tests
//     need zero setup.
//
// An upload record therefore carries one of two shapes:
//   - disk: rel_path points under DATA_DIR, blob_url/blob_pathname NULL
//   - blob: blob_url + blob_pathname set (rel_path mirrors the pathname)
// readUploadBytes() hides the difference from the download routes, so
// records written before this layer existed keep working.
const fs = require('node:fs');
const nodePath = require('node:path');
const { DATA_DIR } = require('./db');

const UPLOADS_DIR = nodePath.join(DATA_DIR, 'uploads');
const BLOB_API_BASE = 'https://blob.vercel-storage.com';
const BLOB_API_VERSION = '7';

function blobEnabled() {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

// The raw Vercel Blob REST calls, isolated behind this one object so the
// rest of the layer (and the tests) can substitute fakes without a real
// token. Endpoints per the Blob REST API:
//   PUT    {base}/<pathname>   upload, returns JSON incl. url + pathname
//   GET    <blob url>          download the bytes
//   POST   {base}/delete       JSON body { urls: [...] }
const blobApi = {
  async put(pathname, data, contentType) {
    const encodedPath = pathname.split('/').map(encodeURIComponent).join('/');
    const res = await fetch(`${BLOB_API_BASE}/${encodedPath}`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${process.env.BLOB_READ_WRITE_TOKEN}`,
        'x-api-version': BLOB_API_VERSION,
        'x-content-type': contentType || 'application/octet-stream',
        'x-add-random-suffix': '0',
        'x-allow-overwrite': '1',
      },
      body: data,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Blob upload failed (HTTP ${res.status}): ${text.slice(0, 200)}`);
    }
    return res.json();
  },

  async get(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Blob download failed (HTTP ${res.status})`);
    return Buffer.from(await res.arrayBuffer());
  },

  async del(urls) {
    const res = await fetch(`${BLOB_API_BASE}/delete`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.BLOB_READ_WRITE_TOKEN}`,
        'x-api-version': BLOB_API_VERSION,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ urls }),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Blob delete failed (HTTP ${res.status}): ${text.slice(0, 200)}`);
    }
    return res.json().catch(() => ({}));
  },
};

// Persist one uploaded file. Returns the storage fields for the upload
// record: { relPath, blobUrl, blobPathname } (blob fields null on disk).
// Throws on provider errors; the caller decides how to surface them.
async function storeUpload({ userId, clientId, requestId, storedName, data, contentType }) {
  if (blobEnabled()) {
    // storedName already starts with "<itemId>-", so the pathname is
    // <userId>/<clientId>/<requestId>/<itemId>-<cleanFilename>.
    const pathname = [userId, clientId, requestId, storedName].join('/');
    const result = await blobApi.put(pathname, data, contentType);
    const savedPathname = (result && result.pathname) || pathname;
    return { relPath: savedPathname, blobUrl: result && result.url, blobPathname: savedPathname };
  }
  const dir = nodePath.join(UPLOADS_DIR, String(userId), String(clientId), String(requestId));
  fs.mkdirSync(dir, { recursive: true });
  const fullPath = nodePath.join(dir, storedName);
  fs.writeFileSync(fullPath, data);
  return { relPath: nodePath.relative(DATA_DIR, fullPath), blobUrl: null, blobPathname: null };
}

// Read an upload's bytes back, from Blob when the record has a blob URL
// and from disk otherwise. Throws when the bytes cannot be retrieved.
async function readUploadBytes(upload) {
  if (upload.blob_url) return blobApi.get(upload.blob_url);
  return fs.readFileSync(nodePath.join(DATA_DIR, upload.rel_path));
}

// Best-effort removal of an upload's stored bytes (used when a request
// is deleted). Never throws: cleanup must not block the deletion.
async function deleteUpload(upload) {
  try {
    if (upload.blob_url) {
      await blobApi.del([upload.blob_url]);
    } else if (upload.rel_path) {
      fs.rmSync(nodePath.join(DATA_DIR, upload.rel_path), { force: true });
    }
  } catch (err) {
    console.error('stored file cleanup failed:', err.message);
  }
}

module.exports = { blobEnabled, storeUpload, readUploadBytes, deleteUpload, blobApi, UPLOADS_DIR };
