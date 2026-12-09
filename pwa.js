// PWA support: web app manifest, service worker, offline page and the
// icon files. Node standard library only; the icons themselves are
// generated PNGs in ./public (see scripts/generate-icons.js).
const fs = require('node:fs');
const nodePath = require('node:path');
const config = require('./config');

const CACHE_NAME = 'docchase-v1';

// The only URLs the service worker is allowed to serve from cache.
// Everything else in the app (authenticated pages, /u links, uploads,
// API calls) always goes to the network, exactly as before.
const PRECACHE_URLS = [
  '/',
  '/offline.html',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon.png',
];

const ICON_FILES = new Set([
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png',
  'apple-touch-icon.png',
]);

// Icons are tiny and immutable per release, so read them once at boot.
const iconBuffers = {};
for (const name of ICON_FILES) {
  try {
    iconBuffers[name] = fs.readFileSync(nodePath.join(__dirname, 'public', name));
  } catch {
    iconBuffers[name] = null;
  }
}

function iconBuffer(name) {
  if (!ICON_FILES.has(name)) return null;
  return iconBuffers[name] || null;
}

function manifestJson() {
  return JSON.stringify(
    {
      name: config.PRODUCT_NAME,
      short_name: config.PRODUCT_NAME,
      description:
        'Document collection for bookkeepers and small accounting firms: ' +
        'one no-login checklist link per client, with automatic email and WhatsApp reminders.',
      start_url: '/dashboard',
      scope: '/',
      display: 'standalone',
      background_color: '#ffffff',
      theme_color: config.DEFAULT_ACCENT,
      icons: [
        { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
        {
          src: '/icons/icon-maskable-512.png',
          sizes: '512x512',
          type: 'image/png',
          purpose: 'maskable',
        },
      ],
    },
    null,
    2
  );
}

// The service worker is deliberately conservative: it only precaches
// the public shell assets above. Navigations are network-first and
// fall back to the offline page only when the network fails; the
// precached assets are cache-first; every other request is a plain
// network passthrough and is never cached.
function serviceWorkerJs() {
  return `// ${config.PRODUCT_NAME} service worker. See pwa.js for the strategy.
const CACHE_NAME = ${JSON.stringify(CACHE_NAME)};
const PRECACHE_URLS = ${JSON.stringify(PRECACHE_URLS)};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names.filter((name) => name !== CACHE_NAME).map((name) => caches.delete(name))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() =>
        caches
          .match('/offline.html', { ignoreSearch: true })
          .then(
            (hit) =>
              hit ||
              new Response('You are offline.', {
                status: 503,
                headers: { 'Content-Type': 'text/plain; charset=utf-8' },
              })
          )
      )
    );
    return;
  }

  if (PRECACHE_URLS.indexOf(url.pathname) !== -1) {
    event.respondWith(
      caches
        .match(request, { ignoreSearch: true })
        .then((hit) => hit || fetch(request))
    );
  }
  // Everything else: plain network passthrough, never cached.
});
`;
}

// Tiny standalone offline page, precached by the service worker and
// shown only when a navigation fails because the network is down.
function offlinePageHtml() {
  const name = config.PRODUCT_NAME;
  const accent = config.DEFAULT_ACCENT;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Offline · ${name}</title>
<style>
  body { margin:0; font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;
    background:#f7f8fc; color:#1c2333; }
  .card { max-width:420px; margin:12vh auto 0; background:#fff; border:1px solid #e2e6f0;
    border-radius:14px; padding:32px 28px; text-align:center; }
  .logo { font-size:28px; font-weight:800; color:#1c2333; text-decoration:none; }
  .logo span { color:${accent}; }
  h1 { font-size:20px; margin:18px 0 8px; }
  p { color:#5b6478; line-height:1.6; margin:0 0 20px; }
  a.btn { display:inline-block; background:${accent}; color:#fff; text-decoration:none;
    padding:11px 22px; border-radius:9px; font-weight:600; }
</style>
</head>
<body>
<div class="card">
  <span class="logo">${name}<span>.</span></span>
  <h1>You are offline</h1>
  <p>${name} needs an internet connection to load your documents.
  Check your connection and try again.</p>
  <a class="btn" href="/dashboard">Try again</a>
</div>
</body>
</html>`;
}

module.exports = {
  CACHE_NAME,
  PRECACHE_URLS,
  iconBuffer,
  manifestJson,
  serviceWorkerJs,
  offlinePageHtml,
};
