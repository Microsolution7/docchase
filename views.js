// HTML views. Server-rendered template strings, no framework. The product
// name always comes from config.js, never hard-coded here.
const config = require('./config');

const NAME = config.PRODUCT_NAME;

function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtDate(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function fmtDateTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  })}, ${d.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'UTC',
  })} UTC`;
}

// 'YYYY-MM-DD' (a request due date) -> 'Jan 31, 2027'.
function fmtDueDate(dueDate) {
  if (!dueDate) return '';
  const d = new Date(`${dueDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function fmtSize(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

const CSS = `
  :root { --ink:#1c2333; --muted:#5b6478; --accent:#2f5cff; --accent-dark:#1f43c4;
    --ok:#12805c; --warn:#b54708; --bad:#b42318; --line:#e2e6f0; --bg:#f7f8fc; --card:#fff; }
  * { box-sizing:border-box; }
  body { margin:0; font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;
    color:var(--ink); background:var(--bg); line-height:1.55; }
  a { color:var(--accent); }
  .wrap { max-width:1020px; margin:0 auto; padding:0 20px; }
  header.top { background:var(--card); border-bottom:1px solid var(--line); }
  header.top .wrap { display:flex; align-items:center; gap:22px; padding-top:14px; padding-bottom:14px; flex-wrap:wrap; }
  .logo { font-weight:800; font-size:22px; color:var(--ink); text-decoration:none; }
  .logo span { color:var(--accent); }
  nav.main { display:flex; gap:16px; flex-wrap:wrap; margin-left:auto; align-items:center; }
  nav.main a { color:var(--ink); text-decoration:none; font-size:15px; }
  nav.main a:hover { color:var(--accent); }
  main { padding:34px 0 70px; }
  h1 { font-size:30px; margin:0 0 8px; }
  h2 { font-size:21px; margin:26px 0 10px; }
  .muted { color:var(--muted); }
  .card { background:var(--card); border:1px solid var(--line); border-radius:12px; padding:20px; margin:14px 0; }
  .btn { display:inline-block; background:var(--accent); color:#fff; border:0; border-radius:8px;
    padding:10px 18px; font-size:15px; cursor:pointer; text-decoration:none; }
  .btn:hover { background:var(--accent-dark); }
  .btn.secondary { background:#fff; color:var(--ink); border:1px solid var(--line); }
  .btn.small { padding:6px 12px; font-size:13px; }
  .btn.danger { background:var(--bad); }
  label { display:block; font-size:14px; font-weight:600; margin:14px 0 5px; }
  input[type=text], input[type=email], input[type=password], input[type=tel], input[type=date], input[type=color], select, textarea {
    width:100%; padding:10px 12px; border:1px solid var(--line); border-radius:8px; font-size:15px; background:#fff; }
  textarea { min-height:110px; }
  .error { background:#fef3f2; border:1px solid #fecdca; color:var(--bad); padding:10px 14px; border-radius:8px; margin:12px 0; }
  .notice { background:#ecfdf3; border:1px solid #a6f4c5; color:var(--ok); padding:10px 14px; border-radius:8px; margin:12px 0; }
  table { width:100%; border-collapse:collapse; font-size:15px; }
  th, td { text-align:left; padding:9px 8px; border-bottom:1px solid var(--line); vertical-align:top; }
  .chip { display:inline-block; padding:2px 10px; border-radius:999px; font-size:12.5px; font-weight:600; }
  .chip.open { background:#fffaeb; color:var(--warn); }
  .chip.complete { background:#ecfdf3; color:var(--ok); }
  .chip.pending { background:#fffaeb; color:var(--warn); }
  .chip.uploaded { background:#eef4ff; color:var(--accent-dark); }
  .chip.answered { background:#eef4ff; color:var(--accent-dark); }
  .chip.accepted { background:#ecfdf3; color:var(--ok); }
  .chip.sent_back { background:#fef3f2; color:var(--bad); }
  .chip.signed { background:#eef4ff; color:var(--accent-dark); }
  .chip.active { background:#ecfdf3; color:var(--ok); }
  .chip.paused { background:#fffaeb; color:var(--warn); }
  .chip.archived { background:#eceef5; color:var(--muted); }
  .tag { display:inline-block; padding:2px 10px; border-radius:999px; font-size:12.5px; font-weight:600;
    background:#eef4ff; color:var(--accent-dark); margin:0 4px 4px 0; }
  .tag form { display:inline; }
  .tag button { background:none; border:0; color:inherit; cursor:pointer; font-size:12.5px; padding:0 0 0 4px; }
  .docbox { background:#f7f8fc; border:1px solid var(--line); border-radius:8px; padding:14px 16px;
    white-space:pre-wrap; max-height:320px; overflow:auto; font-size:14.5px; }
  .sigpad { border:1.5px dashed var(--muted); border-radius:8px; background:#fff; width:100%;
    height:170px; touch-action:none; cursor:crosshair; display:block; }
  .stats { display:grid; grid-template-columns:repeat(auto-fit,minmax(150px,1fr)); gap:12px; margin:14px 0; }
  .stat { background:var(--card); border:1px solid var(--line); border-radius:12px; padding:14px 16px; }
  .stat .n { font-size:24px; font-weight:800; }
  .stat .l { color:var(--muted); font-size:13.5px; }
  .timeline { list-style:none; margin:0; padding:0; }
  .timeline li { padding:8px 0; border-bottom:1px solid var(--line); }
  .timeline li:last-child { border-bottom:0; }
  .timeline .when { color:var(--muted); font-size:13px; margin-right:8px; white-space:nowrap; }
  .filterbar { display:flex; gap:10px; flex-wrap:wrap; align-items:end; }
  .filterbar .f { flex:1 1 160px; }
  .filterbar label { margin-top:0; }
  .answerbox { background:#f7f8fc; border:1px solid var(--line); border-radius:8px; padding:10px 12px; white-space:pre-wrap; }
  .swatches { display:flex; gap:8px; flex-wrap:wrap; margin:6px 0 4px; }
  .swatch { width:30px; height:30px; border-radius:8px; border:2px solid transparent; cursor:pointer; padding:0; }
  .swatch.sel { border-color:var(--ink); }
  .brandlogo { max-height:56px; max-width:200px; display:block; margin-bottom:10px; }
  .progress { height:10px; background:#eceef5; border-radius:99px; overflow:hidden; min-width:110px; }
  .progress > div { height:100%; background:var(--ok); }
  .hero { padding:56px 0 30px; text-align:center; }
  .hero h1 { font-size:42px; line-height:1.15; max-width:760px; margin:0 auto 14px; }
  .hero p { font-size:18.5px; color:var(--muted); max-width:680px; margin:0 auto 24px; }
  .grid3 { display:grid; grid-template-columns:repeat(auto-fit,minmax(250px,1fr)); gap:16px; }
  .price { font-size:34px; font-weight:800; }
  footer { border-top:1px solid var(--line); padding:24px 0 40px; color:var(--muted); font-size:14px; }
  .linkbox { background:#f2f5ff; border:1px dashed var(--accent); border-radius:8px; padding:12px 14px;
    word-break:break-all; font-size:14.5px; }
  .inline { display:inline; }
  .inline button { margin-left:6px; }
  @media (max-width:640px) { .hero h1 { font-size:31px; } h1 { font-size:25px; } }
  /* Responsive list tables (signed-in pages): on phones each row becomes a
     stacked card, with the status chip on the title line, labelled detail
     lines, and side-by-side tap-friendly action buttons. Desktop unchanged. */
  @media (max-width:640px) {
    table.rtable, table.rtable tbody { display:block; width:100%; }
    table.rtable .rt-head { display:none; }
    table.rtable tr { display:block; border:1px solid var(--line); border-radius:10px;
      padding:12px 14px; margin:0 0 12px; background:#fff; }
    table.rtable.rt-float tr { position:relative; }
    table.rtable td { display:block; border-bottom:0; padding:4px 0; }
    table.rtable td:empty { display:none; }
    table.rtable td[data-label]::before { content:attr(data-label); display:block; font-size:12px;
      font-weight:700; color:var(--muted); text-transform:uppercase; letter-spacing:.04em; margin-bottom:2px; }
    table.rtable.rt-float td:first-child { padding-right:100px; }
    table.rtable.rt-float td.rt-chipcell { position:absolute; top:12px; right:14px; padding:0; }
    table.rtable td.rt-actions { display:flex; gap:10px; padding-top:10px; }
    table.rtable td.rt-actions .btn { flex:1; text-align:center; padding:10px 12px; font-size:14px; }
    img { max-width:100%; }
  }
`;

function layout({ title, user, body, wide, headExtra }) {
  const nav = user
    ? `<nav class="main">
        <a href="/dashboard">Dashboard</a>
        <a href="/clients">Clients</a>
        <a href="/templates">Templates</a>
        <a href="/requests/new">New request</a>
        <a href="/settings">Settings</a>
        <a href="/billing">Billing</a>
        <form class="inline" method="post" action="/logout"><button class="btn secondary small" type="submit">Log out</button></form>
      </nav>`
    : `<nav class="main">
        <a href="/pricing">Pricing</a>
        <a href="/login">Log in</a>
        <a class="btn small" href="/signup">Start free</a>
      </nav>`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · ${esc(NAME)}</title>
${PWA_HEAD}
<style>${CSS}</style>
${headExtra || ''}
</head>
<body>
<header class="top"><div class="wrap">
  <a class="logo" href="${user ? '/dashboard' : '/'}">${esc(NAME)}<span>.</span></a>
  ${nav}
</div></header>
<main><div class="wrap">${body}</div></main>
<footer><div class="wrap">${esc(NAME)} · ${esc(config.PRODUCT_TAGLINE)} Made for bookkeepers and small accounting firms.</div></footer>
${PWA_SCRIPT}
</body>
</html>`;
}

// PWA metadata and service worker registration, shared by both layouts
// (the signed-in app layout and the public marketing shell). The
// manifest, icons and /sw.js itself are served from app.js / pwa.js.
const PWA_HEAD = `
<link rel="manifest" href="/manifest.webmanifest">
<meta name="theme-color" content="${config.DEFAULT_ACCENT}">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<meta name="apple-mobile-web-app-title" content="${esc(NAME)}">
<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">`;

const PWA_SCRIPT = `<script>if('serviceWorker' in navigator){window.addEventListener('load',function(){navigator.serviceWorker.register('/sw.js').catch(function(){});});}</script>`;

function messagePage({ title, heading, text, user }) {
  return layout({
    title,
    user,
    body: `<div class="card"><h1>${esc(heading)}</h1><p>${esc(text)}</p></div>`,
  });
}

// --- public marketing shell --------------------------------------------------
// The public pages (landing, pricing, terms, privacy) use their own layout
// and their own scoped stylesheet (.pub ...) so the signed-in app pages keep
// the original layout() and CSS above, untouched.

const PUBLIC_CSS = `
  .pub { --ink:#1c2333; --muted:#5b6478; --accent:#2f5cff; --accent-dark:#1f43c4;
    --ok:#12805c; --warn:#b54708; --line:#e2e6f0; --bg:#f7f8fc; --card:#fff;
    font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;
    color:var(--ink); background:var(--bg); line-height:1.6; }
  .pub * { box-sizing:border-box; }
  .pub a { color:var(--accent); }
  .pub .pwrap { max-width:1140px; margin:0 auto; padding:0 22px; }
  .pub .p-header { position:sticky; top:0; z-index:50; background:rgba(255,255,255,.96);
    border-bottom:1px solid var(--line); }
  .pub .p-header .pwrap { display:flex; align-items:center; gap:26px; padding-top:13px; padding-bottom:13px; }
  .pub .p-logo { font-weight:800; font-size:23px; color:var(--ink); text-decoration:none; letter-spacing:-.02em; }
  .pub .p-logo span { color:var(--accent); }
  .pub .p-nav { display:flex; gap:20px; margin-left:auto; align-items:center; flex-wrap:wrap; }
  .pub .p-nav a { color:var(--ink); text-decoration:none; font-size:15px; font-weight:500; }
  .pub .p-nav a:hover { color:var(--accent); }
  .pub .p-btn { display:inline-block; background:var(--accent); color:#fff; border:0; border-radius:10px;
    padding:11px 22px; font-size:15.5px; font-weight:600; cursor:pointer; text-decoration:none;
    box-shadow:0 2px 8px rgba(47,92,255,.25); }
  .pub .p-btn:hover { background:var(--accent-dark); color:#fff; }
  .pub .p-btn.ghost { background:#fff; color:var(--ink); border:1px solid var(--line); box-shadow:none; }
  .pub .p-btn.ghost:hover { border-color:var(--accent); color:var(--accent); }
  .pub .p-btn.small { padding:8px 16px; font-size:14.5px; }
  .pub main { display:block; }
  .pub section { padding:64px 0 8px; }
  .pub h1 { font-size:44px; line-height:1.12; letter-spacing:-.02em; margin:0 0 16px; }
  .pub h2 { font-size:30px; line-height:1.2; letter-spacing:-.015em; margin:0 0 12px; }
  .pub h3 { font-size:18.5px; margin:0 0 8px; }
  .pub .lede { font-size:19px; color:var(--muted); }
  .pub .muted { color:var(--muted); }
  .pub .kicker { text-transform:uppercase; letter-spacing:.12em; font-size:12.5px; font-weight:700;
    color:var(--accent); margin:0 0 10px; }
  .pub .center { text-align:center; }
  .pub .narrow { max-width:760px; margin-left:auto; margin-right:auto; }

  .pub .p-hero { padding:64px 0 30px; background:linear-gradient(180deg,#eef3ff 0%,var(--bg) 88%); }
  .pub .p-hero .cols { display:grid; grid-template-columns:1.02fr .98fr; gap:44px; align-items:center; }
  .pub .p-hero p.sub { font-size:19px; color:var(--muted); margin:0 0 26px; }
  .pub .p-cta { display:flex; gap:12px; flex-wrap:wrap; align-items:center; }
  .pub .p-cta .fine { font-size:13.5px; color:var(--muted); width:100%; margin-top:2px; }

  /* CSS-only product mockups */
  .pub .mock { background:#fff; border:1px solid var(--line); border-radius:16px;
    box-shadow:0 18px 44px rgba(28,35,51,.13); overflow:hidden; }
  .pub .mock .bar { display:flex; gap:6px; align-items:center; padding:10px 14px;
    border-bottom:1px solid var(--line); background:#fbfcfe; }
  .pub .mock .bar i { width:10px; height:10px; border-radius:50%; background:#dfe4f0; display:block; }
  .pub .mock .bar .addr { margin-left:8px; font-size:12px; color:var(--muted); background:#eef1f8;
    border-radius:6px; padding:2px 10px; }
  .pub .mock .body { padding:18px 20px 20px; }
  .pub .mock h4 { margin:0 0 2px; font-size:16.5px; }
  .pub .mock .sub2 { font-size:13px; color:var(--muted); margin:0 0 12px; }
  .pub .mrow { display:flex; align-items:center; gap:10px; padding:9px 0; border-bottom:1px solid #eef1f8; font-size:14.5px; }
  .pub .mrow:last-child { border-bottom:0; }
  .pub .tick { width:22px; height:22px; border-radius:50%; background:#ecfdf3; color:var(--ok);
    font-size:13px; font-weight:800; display:flex; align-items:center; justify-content:center; flex:none; }
  .pub .tick.wait { background:#fffaeb; color:var(--warn); }
  .pub .pill { margin-left:auto; font-size:12px; font-weight:700; padding:2px 9px; border-radius:999px;
    background:#ecfdf3; color:var(--ok); white-space:nowrap; }
  .pub .pill.wait { background:#fffaeb; color:var(--warn); }
  .pub .pill.sig { background:#eef4ff; color:var(--accent-dark); }
  .pub .pbar { height:9px; background:#eceef5; border-radius:99px; overflow:hidden; margin:10px 0 4px; }
  .pub .pbar > div { height:100%; background:var(--ok); border-radius:99px; }
  .pub .mtimeline { margin-top:14px; border-top:1px dashed var(--line); padding-top:12px; }
  .pub .mtimeline .trow { display:flex; gap:10px; font-size:13.5px; color:var(--muted); padding:3px 0; align-items:baseline; }
  .pub .mtimeline .dot { width:8px; height:8px; border-radius:50%; background:var(--accent); flex:none; position:relative; top:-1px; }
  .pub .mtimeline .dot.off { background:#cdd5e4; }
  .pub .float-note { margin-top:12px; background:#1c2333; color:#fff; border-radius:12px; padding:11px 15px;
    font-size:13.5px; box-shadow:0 10px 24px rgba(28,35,51,.22); }
  .pub .float-note strong { color:#8fb0ff; }

  .pub .stats { display:grid; grid-template-columns:repeat(4,1fr); gap:14px; margin:34px 0 6px; }
  .pub .stat { background:#fff; border:1px solid var(--line); border-radius:14px; padding:18px; text-align:center; }
  .pub .stat .big { font-size:21px; font-weight:800; letter-spacing:-.01em; }
  .pub .stat .lbl { font-size:13.5px; color:var(--muted); margin-top:3px; }

  .pub .feat { display:grid; grid-template-columns:1fr 1fr; gap:44px; align-items:center; padding:30px 0; }
  .pub .feat.flip .vis { order:-1; }
  .pub .feat ul { margin:10px 0 0; padding:0; list-style:none; }
  .pub .feat ul li { padding:5px 0 5px 26px; position:relative; font-size:15.5px; }
  .pub .feat ul li::before { content:"\\2713"; position:absolute; left:0; color:var(--ok); font-weight:800; }
  .pub .phone { max-width:320px; margin:0 auto; background:#fff; border:1px solid var(--line);
    border-radius:30px; box-shadow:0 16px 38px rgba(28,35,51,.13); padding:14px 14px 18px; }
  .pub .phone .notch { width:90px; height:5px; border-radius:99px; background:#e2e6f0; margin:2px auto 14px; }
  .pub .bubble { border-radius:14px; padding:10px 13px; font-size:14px; margin:0 0 10px; max-width:92%; }
  .pub .bubble.in { background:#eef4ff; border-bottom-left-radius:4px; }
  .pub .bubble.out { background:#ecfdf3; border-bottom-right-radius:4px; margin-left:auto; }
  .pub .bubble .who { display:block; font-size:11.5px; font-weight:700; color:var(--muted); margin-bottom:3px; }
  .pub .sigcard { padding:22px; }
  .pub .docline { height:9px; border-radius:99px; background:#e8ecf5; margin:9px 0; }
  .pub .sigbox { border:1.5px dashed #b9c4dd; border-radius:10px; margin-top:16px; padding:10px 14px 4px; background:#fbfcfe; }
  .pub .sigbox .cap { font-size:11.5px; color:var(--muted); border-top:1px solid var(--line); padding-top:5px; margin-top:2px; }

  .pub .steps { display:grid; grid-template-columns:repeat(3,1fr); gap:16px; margin-top:8px; }
  .pub .step { background:#fff; border:1px solid var(--line); border-radius:14px; padding:22px; }
  .pub .step .num { width:34px; height:34px; border-radius:50%; background:var(--accent); color:#fff;
    font-weight:800; display:flex; align-items:center; justify-content:center; margin-bottom:12px; }

  .pub .ctable { width:100%; border-collapse:separate; border-spacing:0; background:#fff;
    border:1px solid var(--line); border-radius:14px; overflow:hidden; font-size:15.5px; margin-top:10px; }
  .pub .ctable th, .pub .ctable td { padding:14px 16px; text-align:left; border-bottom:1px solid var(--line); vertical-align:top; }
  .pub .ctable tr:last-child th, .pub .ctable tr:last-child td { border-bottom:0; }
  .pub .ctable thead th { background:#f2f5ff; font-size:16px; }
  .pub .ctable thead th.us { background:var(--accent); color:#fff; }
  .pub .ctable td.us { background:#f7faff; font-weight:600; }
  .pub .ctable th.rowh { font-weight:600; color:var(--muted); width:24%; }

  .pub .slider { position:relative; margin-top:12px; }
  .pub .slides { overflow:hidden; border-radius:16px; }
  .pub .track { display:flex; transition:transform .55s ease; }
  .pub .slide { min-width:100%; background:#1c2333; color:#eef1f8; padding:44px 48px; }
  .pub .slide .prob { font-size:24px; font-weight:700; line-height:1.3; margin:0 0 12px; }
  .pub .slide .sol { font-size:16.5px; color:#b9c6e8; margin:0; max-width:640px; }
  .pub .slide .tag2 { display:inline-block; font-size:12px; font-weight:700; letter-spacing:.1em;
    text-transform:uppercase; color:#8fb0ff; border:1px solid #3a4a75; border-radius:999px; padding:3px 11px; margin-bottom:16px; }
  .pub .snav { display:flex; gap:10px; align-items:center; justify-content:center; margin-top:16px; }
  .pub .snav button { width:38px; height:38px; border-radius:50%; border:1px solid var(--line);
    background:#fff; color:var(--ink); font-size:17px; cursor:pointer; line-height:1; }
  .pub .snav button:hover { border-color:var(--accent); color:var(--accent); }
  .pub .dots { display:flex; gap:7px; }
  .pub .dots i { width:9px; height:9px; border-radius:50%; background:#cdd5e4; display:block; cursor:pointer; }
  .pub .dots i.on { background:var(--accent); }

  .pub .prices { display:grid; grid-template-columns:1fr 1fr; gap:18px; margin-top:12px; align-items:stretch; }
  .pub .plan { background:#fff; border:1px solid var(--line); border-radius:16px; padding:28px; display:flex; flex-direction:column; }
  .pub .plan.hot { border:2px solid var(--accent); box-shadow:0 14px 34px rgba(47,92,255,.14); position:relative; }
  .pub .plan .flag { position:absolute; top:-13px; left:24px; background:var(--accent); color:#fff;
    font-size:12px; font-weight:700; padding:3px 12px; border-radius:999px; letter-spacing:.04em; }
  .pub .plan .amount { font-size:40px; font-weight:800; letter-spacing:-.02em; }
  .pub .plan .amount small { font-size:15px; color:var(--muted); font-weight:500; }
  .pub .plan ul { list-style:none; margin:14px 0 22px; padding:0; }
  .pub .plan ul li { padding:5px 0 5px 26px; position:relative; font-size:15.5px; }
  .pub .plan ul li::before { content:"\\2713"; position:absolute; left:0; color:var(--ok); font-weight:800; }
  .pub .plan .p-btn { margin-top:auto; text-align:center; }

  .pub .tplgrid { display:grid; grid-template-columns:repeat(auto-fit,minmax(200px,1fr)); gap:12px; margin-top:10px; }
  .pub .tpl { background:#fff; border:1px solid var(--line); border-radius:12px; padding:14px 16px; font-weight:600; font-size:15px; }
  .pub .tpl span { display:block; font-weight:400; color:var(--muted); font-size:13.5px; margin-top:2px; }

  .pub .faq { max-width:820px; margin:10px auto 0; }
  .pub .faq details { background:#fff; border:1px solid var(--line); border-radius:12px; padding:16px 20px; margin:0 0 10px; }
  .pub .faq summary { font-weight:700; font-size:16.5px; cursor:pointer; }
  .pub .faq p { margin:10px 0 2px; color:var(--muted); font-size:15.5px; }

  .pub .legal { max-width:820px; margin:0 auto; background:#fff; border:1px solid var(--line);
    border-radius:16px; padding:34px 38px; }
  .pub .legal h2 { font-size:20px; margin:24px 0 8px; }
  .pub .legal h2:first-of-type { margin-top:6px; }

  .pub footer { margin-top:70px; background:#141a29; color:#aeb9d4; }
  .pub footer .cols { display:grid; grid-template-columns:1.6fr 1fr 1fr 1fr; gap:30px; padding:46px 0 30px; }
  .pub footer .flogo { font-weight:800; font-size:22px; color:#fff; text-decoration:none; }
  .pub footer .flogo span { color:#8fb0ff; }
  .pub footer p { font-size:14.5px; margin:10px 0 0; max-width:300px; }
  .pub footer h5 { color:#fff; font-size:14px; text-transform:uppercase; letter-spacing:.09em; margin:4px 0 12px; }
  .pub footer ul { list-style:none; margin:0; padding:0; }
  .pub footer li { margin:0 0 9px; }
  .pub footer a { color:#aeb9d4; text-decoration:none; font-size:14.5px; }
  .pub footer a:hover { color:#fff; }
  .pub .bottomline { border-top:1px solid #26314d; padding:18px 0 24px; display:flex; gap:14px;
    flex-wrap:wrap; justify-content:space-between; font-size:13.5px; }

  @media (max-width:900px) {
    .pub .p-hero .cols, .pub .feat { grid-template-columns:1fr; }
    .pub .feat.flip .vis { order:0; }
    .pub .stats { grid-template-columns:repeat(2,1fr); }
    .pub .steps, .pub .prices { grid-template-columns:1fr; }
    .pub footer .cols { grid-template-columns:1fr 1fr; }
    .pub h1 { font-size:33px; }
    .pub h2 { font-size:25px; }
    .pub .slide { padding:32px 24px; }
    .pub .slide .prob { font-size:20px; }
    .pub .p-nav a:not(.p-btn) { display:none; }
    .pub .p-nav a.p-btn { display:inline-block; }
    .pub section { padding:44px 0 4px; }
    .pub .ctable { font-size:14px; }
    .pub .ctable th, .pub .ctable td { padding:10px 11px; }
  }
`;

const SUPPORT_EMAIL = 'support@docchase.app';

function publicLayout({ title, description, body }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · ${esc(NAME)}</title>
${description ? `<meta name="description" content="${esc(description)}">` : ''}
${PWA_HEAD}
<style>${PUBLIC_CSS}</style>
</head>
<body>
<div class="pub">
<header class="p-header"><div class="pwrap">
  <a class="p-logo" href="/">${esc(NAME)}<span>.</span></a>
  <nav class="p-nav">
    <a href="/#features">Features</a>
    <a href="/#how">How it works</a>
    <a href="/#compare">Compare</a>
    <a href="/pricing">Pricing</a>
    <a href="/#faq">FAQ</a>
    <a href="/login">Log in</a>
    <a class="p-btn small" href="/signup">Start free</a>
  </nav>
</div></header>
<main>${body}</main>
<footer><div class="pwrap">
  <div class="cols">
    <div>
      <a class="flogo" href="/">${esc(NAME)}<span>.</span></a>
      <p>The document-collection tool for bookkeepers and small accounting firms.
      One link per client, automatic reminders, nothing for your clients to log into.</p>
    </div>
    <div>
      <h5>Product</h5>
      <ul>
        <li><a href="/#features">Features</a></li>
        <li><a href="/pricing">Pricing</a></li>
        <li><a href="/#templates">Templates</a></li>
        <li><a href="/#compare">Compare</a></li>
      </ul>
    </div>
    <div>
      <h5>Support</h5>
      <ul>
        <li><a href="/#faq">FAQ</a></li>
        <li><a href="mailto:${SUPPORT_EMAIL}">Contact us</a></li>
        <li><a href="/login">Log in</a></li>
        <li><a href="/signup">Start free</a></li>
      </ul>
    </div>
    <div>
      <h5>Legal</h5>
      <ul>
        <li><a href="/terms">Terms</a></li>
        <li><a href="/privacy">Privacy</a></li>
      </ul>
    </div>
  </div>
  <div class="bottomline">
    <span>© ${new Date().getFullYear()} ${esc(NAME)}. All rights reserved.</span>
    <span>Made for bookkeepers.</span>
  </div>
</div></footer>
</div>
${PWA_SCRIPT}
</body>
</html>`;
}

// --- landing + pricing -------------------------------------------------------

function pricingCards() {
  return `<div class="grid3">
    <div class="card">
      <h2>Free</h2>
      <div class="price">$0</div>
      <p class="muted">Try it with your first clients.</p>
      <p>Up to ${config.FREE_CLIENT_LIMIT} clients<br>Unlimited document requests<br>Automatic email reminders<br>No-login upload links</p>
      <a class="btn secondary" href="/signup">Start free</a>
    </div>
    <div class="card">
      <h2>Pro</h2>
      <div class="price">$${config.PRICE_MONTHLY_USD}<span style="font-size:16px" class="muted">/month</span></div>
      <p class="muted">One flat price. No per-request limits, ever.</p>
      <p>Unlimited clients<br>Unlimited document requests<br>Email + WhatsApp reminders<br>Monthly recurring requests<br>Your firm name on every client page</p>
      <a class="btn" href="/signup">Start free, upgrade anytime</a>
    </div>
  </div>`;
}

function publicPricingCards() {
  return `<div class="prices">
    <div class="plan">
      <h3>Free</h3>
      <div class="amount">$0</div>
      <p class="muted">Try it with your first clients, for as long as you like.</p>
      <ul>
        <li>Up to ${config.FREE_CLIENT_LIMIT} clients</li>
        <li>Unlimited document requests</li>
        <li>No-login upload links</li>
        <li>Automatic email reminders</li>
        <li>All 10 built-in templates</li>
      </ul>
      <a class="p-btn ghost" href="/signup">Start free</a>
    </div>
    <div class="plan hot">
      <span class="flag">PRO</span>
      <h3>Pro</h3>
      <div class="amount">$${config.PRICE_MONTHLY_USD}<small>/month</small></div>
      <p class="muted">Or $${config.PRICE_YEARLY_USD} a year. One flat price, no per-request limits, ever.</p>
      <ul>
        <li>Unlimited clients and requests</li>
        <li>Email + WhatsApp reminders</li>
        <li>Questions and e-signatures in every checklist</li>
        <li>Due dates and custom reminder rhythms</li>
        <li>Monthly recurring requests</li>
        <li>Your logo and colours on client pages</li>
        <li>Google Drive export</li>
      </ul>
      <a class="p-btn" href="/signup">Start free, upgrade anytime</a>
    </div>
  </div>`;
}

function landingPage() {
  const body = `
  <section class="p-hero"><div class="pwrap">
    <div class="cols">
      <div>
        <p class="kicker">For bookkeepers &amp; small accounting firms</p>
        <h1>Stop chasing clients for documents.</h1>
        <p class="sub">Every month you email, call and wait while clients sit on the receipts,
        invoices and bank statements you need to close their books. ${esc(NAME)} gives each client
        one simple link, collects documents, answers and signatures through it, and reminds them
        automatically until everything is in. Flat $${config.PRICE_MONTHLY_USD} a month.</p>
        <div class="p-cta">
          <a class="p-btn" href="/signup">Start free</a>
          <a class="p-btn ghost" href="/pricing">See pricing</a>
          <span class="fine">Free for your first ${config.FREE_CLIENT_LIMIT} clients. No card needed to start.</span>
        </div>
      </div>
      <div>
        <div class="mock" role="img" aria-label="A ${esc(NAME)} request showing documents arriving">
          <div class="bar"><i></i><i></i><i></i><span class="addr">app · March bookkeeping request</span></div>
          <div class="body">
            <h4>March bookkeeping · Sunrise Bakery</h4>
            <p class="sub2">Sent to the client as one link · Due Mar 31</p>
            <div class="pbar"><div style="width:75%"></div></div>
            <p class="sub2" style="margin:0 0 6px">3 of 4 items received</p>
            <div class="mrow"><span class="tick">✓</span> Bank statements <span class="pill">Received</span></div>
            <div class="mrow"><span class="tick">✓</span> Receipts and bills <span class="pill">Received</span></div>
            <div class="mrow"><span class="tick">✓</span> Signed engagement letter <span class="pill sig">Signed</span></div>
            <div class="mrow"><span class="tick wait">…</span> Sales invoices <span class="pill wait">Waiting</span></div>
            <div class="mtimeline">
              <div class="trow"><span class="dot"></span> Day 0 · Request sent by email and WhatsApp</div>
              <div class="trow"><span class="dot"></span> Day 3 · Reminder sent · 2 items arrived</div>
              <div class="trow"><span class="dot off"></span> Day 5 · Next reminder, only if something is still missing</div>
            </div>
          </div>
        </div>
        <div class="float-note"><strong>Just now:</strong> your client uploaded Receipts.pdf from their phone. You did nothing.</div>
      </div>
    </div>

    <div class="stats">
      <div class="stat"><div class="big">10</div><div class="lbl">ready-made templates included</div></div>
      <div class="stat"><div class="big">$${config.PRICE_MONTHLY_USD} flat</div><div class="lbl">no per-request limits, no tiers</div></div>
      <div class="stat"><div class="big">No login</div><div class="lbl">for your clients, ever</div></div>
      <div class="stat"><div class="big">Email + WhatsApp</div><div class="lbl">automatic reminders on both</div></div>
    </div>
  </div></section>

  <section id="features"><div class="pwrap">
    <p class="kicker center">Features</p>
    <h2 class="center">Everything between “please send” and “got it”</h2>
    <p class="lede center narrow">One checklist per client, one link, and the follow-up happens on its own.</p>

    <div class="feat">
      <div>
        <h3>One link. No account, no password, no app.</h3>
        <p class="muted">The clients you chase are exactly the ones who will never log into a portal.
        Your client opens one link, sees a short checklist, and uploads photos or PDFs straight
        from their phone. When everything is in, the link says so and the reminders stop.</p>
        <ul>
          <li>Works on any phone or computer, nothing to install</li>
          <li>Clients see only their own checklist</li>
          <li>Progress is visible to you and to them</li>
        </ul>
      </div>
      <div class="vis">
        <div class="mock">
          <div class="bar"><i></i><i></i><i></i><span class="addr">your firm's checklist link</span></div>
          <div class="body">
            <h4>Documents for March</h4>
            <p class="sub2">2 of 4 received</p>
            <div class="mrow"><span class="tick">✓</span> Bank statements <span class="pill">Received</span></div>
            <div class="mrow"><span class="tick wait">…</span> Receipts and bills <span class="pill wait">Tap to upload</span></div>
            <div class="mrow"><span class="tick wait">?</span> Any staff changes this month? <span class="pill wait">Answer</span></div>
            <div class="mrow"><span class="tick wait">…</span> Engagement letter <span class="pill sig">Sign</span></div>
          </div>
        </div>
      </div>
    </div>

    <div class="feat flip">
      <div>
        <h3>Documents, answers and signatures in one checklist</h3>
        <p class="muted">A request is rarely just files. Mix three kinds of items in a single
        checklist: files to upload, questions the client answers in text, and documents to sign.
        You review each item as it lands and accept it, or send it back with a note.</p>
        <ul>
          <li>File items for statements, receipts, invoices, payroll records</li>
          <li>Question items for the things clients usually answer by email</li>
          <li>Signature items for engagement letters, signed on the phone</li>
        </ul>
      </div>
      <div class="vis">
        <div class="mock sigcard">
          <h4 style="margin-bottom:4px">Engagement letter</h4>
          <p class="sub2">Please read and sign to confirm our monthly bookkeeping service.</p>
          <div class="docline" style="width:92%"></div>
          <div class="docline" style="width:97%"></div>
          <div class="docline" style="width:84%"></div>
          <div class="docline" style="width:90%"></div>
          <div class="sigbox">
            <svg width="170" height="44" viewBox="0 0 170 44" aria-hidden="true"><path d="M6 34 C 22 6, 34 40, 48 20 S 74 8, 84 24 S 112 38, 128 16 S 154 10, 164 22" fill="none" stroke="#2f5cff" stroke-width="2.4" stroke-linecap="round"/></svg>
            <div class="cap">Signed on the client's phone · name, date and time recorded</div>
          </div>
        </div>
      </div>
    </div>

    <div class="feat">
      <div>
        <h3>Reminders that send themselves, then stop</h3>
        <p class="muted">Pick a rhythm when you create the request: a gentle monthly nudge, a
        tax-season countdown, or your own set of days. Reminders go out by email and WhatsApp,
        name exactly what is still missing, and stop the moment the last item arrives.</p>
        <ul>
          <li>Due dates shown to the client on every reminder</li>
          <li>You get an email the moment something is uploaded</li>
          <li>One more email when a request is fully complete</li>
        </ul>
      </div>
      <div class="vis">
        <div class="phone">
          <div class="notch"></div>
          <div class="bubble in"><span class="who">Email · Day 0</span>Hi, here is your document checklist for March. Due Mar 31: statements, receipts, invoices.</div>
          <div class="bubble out"><span class="who">WhatsApp · Day 3</span>Quick reminder: we are still missing your sales invoices. Your link is the same one, no login needed.</div>
          <div class="bubble in"><span class="who">Email · Day 5</span>Everything is in. Thank you. No more reminders for this request.</div>
        </div>
      </div>
    </div>

    <div class="feat flip">
      <div>
        <h3>Files kept properly, not lost in inboxes</h3>
        <p class="muted">Every upload is stored in permanent cloud storage, organised by client
        and request. Download a single file or the whole request as one ZIP whenever you need it,
        and send finished requests straight to your Google Drive.</p>
        <ul>
          <li>Permanent cloud storage, not temporary hosting space</li>
          <li>One-click ZIP of a full request, answers included</li>
          <li>Optional automatic export to Google Drive</li>
          <li>Your logo and colours on every client page</li>
        </ul>
      </div>
      <div class="vis">
        <div class="mock">
          <div class="bar"><i></i><i></i><i></i><span class="addr">storage · Sunrise Bakery</span></div>
          <div class="body">
            <div class="mrow"><span class="tick">✓</span> March statements.pdf <span class="pill">Stored</span></div>
            <div class="mrow"><span class="tick">✓</span> Receipts (14 photos) <span class="pill">Stored</span></div>
            <div class="mrow"><span class="tick">✓</span> Invoices.zip export <span class="pill sig">To Drive</span></div>
            <div class="mrow"><span class="tick">✓</span> Whole request as ZIP <span class="pill">Download</span></div>
          </div>
        </div>
      </div>
    </div>
  </div></section>

  <section id="templates"><div class="pwrap">
    <p class="kicker center">Templates</p>
    <h2 class="center">Start from a pack, not a blank page</h2>
    <p class="lede center narrow">Ten built-in checklists for the work bookkeepers repeat every month. Adjust any of them, or save your own.</p>
    <div class="tplgrid">
      <div class="tpl">Monthly Bookkeeping Pack<span>Statements, receipts, invoices, payroll</span></div>
      <div class="tpl">Tax Season Pack<span>The annual document round-up</span></div>
      <div class="tpl">New Client Onboarding<span>Details, answers and a signed letter</span></div>
      <div class="tpl">Month-End Close<span>Everything needed to close the month</span></div>
      <div class="tpl">Payroll Pack<span>Hours, changes and new starter details</span></div>
      <div class="tpl">Sales Tax / VAT Pack<span>Returns evidence in one place</span></div>
      <div class="tpl">Year-End Pack<span>Adjustments and year-end records</span></div>
      <div class="tpl">Expense Receipts<span>Receipts without the shoebox</span></div>
      <div class="tpl">Bank &amp; Card Statements<span>Every account, every month</span></div>
      <div class="tpl">Business Tax Return<span>The records a return needs</span></div>
    </div>
  </div></section>

  <section id="how"><div class="pwrap">
    <p class="kicker center">How it works</p>
    <h2 class="center">Three steps, then it runs itself</h2>
    <div class="steps">
      <div class="step"><div class="num">1</div><h3>Create a request</h3>
        <p class="muted">Pick a client and a template, set a due date and a reminder rhythm. Monthly requests can repeat on their own.</p></div>
      <div class="step"><div class="num">2</div><h3>Send the link</h3>
        <p class="muted">Your client gets one link by email and WhatsApp. No account, no password: they upload, answer and sign from their phone.</p></div>
      <div class="step"><div class="num">3</div><h3>Documents come in, chased for you</h3>
        <p class="muted">Reminders go out until everything arrives. You watch one dashboard, accept items or send them back with a note, and download the lot as a ZIP.</p></div>
    </div>
  </div></section>

  <section id="compare"><div class="pwrap">
    <p class="kicker center">Compare</p>
    <h2 class="center">The honest comparison</h2>
    <p class="lede center narrow">The three ways bookkeepers collect client documents today, side by side.</p>
    <table class="ctable">
      <thead><tr><th></th><th class="us">${esc(NAME)}</th><th>Content Snare</th><th>TaxDome</th></tr></thead>
      <tbody>
        <tr><th class="rowh">Price</th>
          <td class="us">$${config.PRICE_MONTHLY_USD}/month flat ($${config.PRICE_YEARLY_USD}/year)</td>
          <td>From $43/month</td>
          <td>From $1,500/year</td></tr>
        <tr><th class="rowh">Does the client log in?</th>
          <td class="us">No login. One link.</td>
          <td>No login</td>
          <td>Client account and login required</td></tr>
        <tr><th class="rowh">WhatsApp reminders</th>
          <td class="us">Yes, built in</td>
          <td>No</td>
          <td>No</td></tr>
        <tr><th class="rowh">Limits</th>
          <td class="us">No per-request limits</td>
          <td>Metered by active requests</td>
          <td>Priced per active client</td></tr>
      </tbody>
    </table>
    <p class="muted center" style="margin-top:12px">Full practice-management suites do much more than document collection, and charge for it.
    If collecting documents is the job, ${esc(NAME)} is the focused tool at a focused price.</p>
  </div></section>

  <section><div class="pwrap">
    <p class="kicker center">Sound familiar?</p>
    <h2 class="center">The problems every bookkeeper knows</h2>
    <div class="slider" id="dcSlider">
      <div class="slides"><div class="track">
        <div class="slide"><span class="tag2">Problem 1</span>
          <p class="prob">“Clients ignore document emails for weeks.”</p>
          <p class="sol">One email is easy to ignore. ${esc(NAME)} sends a polite ladder of reminders by email and WhatsApp that name exactly what is missing, and stops the moment it arrives. You stop being the reminder.</p></div>
        <div class="slide"><span class="tag2">Problem 2</span>
          <p class="prob">“Every client sends files a different way.”</p>
          <p class="sol">Some email, some text photos, some use a portal once and forget the password. With ${esc(NAME)} there is one link and one checklist per client, so everything lands in the same place, organised by request.</p></div>
        <div class="slide"><span class="tag2">Problem 3</span>
          <p class="prob">“Tax season turns into chaos.”</p>
          <p class="sol">Set a due date and pick the deadline rhythm: reminders tighten as the date approaches, your dashboard shows who is complete and who is not, and complete requests export as one ZIP or straight to Drive.</p></div>
      </div></div>
      <div class="snav">
        <button type="button" id="dcPrev" aria-label="Previous slide">‹</button>
        <div class="dots" id="dcDots"><i class="on"></i><i></i><i></i></div>
        <button type="button" id="dcNext" aria-label="Next slide">›</button>
      </div>
    </div>
  </div></section>

  <section id="pricing"><div class="pwrap">
    <p class="kicker center">Pricing</p>
    <h2 class="center">One flat price. That is the whole pricing page, almost.</h2>
    <p class="lede center narrow">No per-request metering, no tier that jumps in tax season. <a href="/pricing">See full pricing</a>.</p>
    ${publicPricingCards()}
  </div></section>

  <section id="faq"><div class="pwrap">
    <p class="kicker center">FAQ</p>
    <h2 class="center">Questions bookkeepers ask us</h2>
    <div class="faq">
      <details><summary>Does my client need an account or a password?</summary>
        <p>No. Your client receives one link and opens it. There is nothing to sign up for, nothing to install and no password to forget. They upload files, answer questions and sign documents from the same page.</p></details>
      <details><summary>How do the reminders work?</summary>
        <p>When you create a request you pick a rhythm, for example days 0, 3, 5 and 7, a gentler monthly pattern, or a tax-season countdown to a due date. Reminders go out by email, and by WhatsApp where it is connected, and each one lists what is still missing. They stop automatically when the request is complete.</p></details>
      <details><summary>What can clients send me?</summary>
        <p>Photos and PDFs of documents such as bank statements, receipts and invoices, typed answers to your questions, and electronic signatures on documents like engagement letters. You review each item and accept it or send it back with a note.</p></details>
      <details><summary>Where are the files stored?</summary>
        <p>In permanent cloud storage, organised by client and request. You can download any single file or the whole request as one ZIP at any time, and finished requests can export automatically to your Google Drive.</p></details>
      <details><summary>Can I use my own firm's logo and colours?</summary>
        <p>Yes. Upload your logo and pick your accent colour in Settings, and your client pages and reminder emails carry your firm's branding rather than ours.</p></details>
      <details><summary>How does billing work?</summary>
        <p>The free plan covers your first ${config.FREE_CLIENT_LIMIT} clients for as long as you like. Pro is $${config.PRICE_MONTHLY_USD} a month or $${config.PRICE_YEARLY_USD} a year, flat. Paid checkout opens at launch: sign up free now and you join at this launch pricing when it opens, with no per-request charges added later.</p></details>
    </div>
    <p class="center" style="margin-top:34px">
      <a class="p-btn" href="/signup">Start free with your first clients</a>
    </p>
  </div></section>

  <script>
  (function () {
    var slider = document.getElementById('dcSlider');
    if (!slider) return;
    var track = slider.querySelector('.track');
    var slides = slider.querySelectorAll('.slide');
    var dots = slider.querySelectorAll('#dcDots i');
    var i = 0, timer = null;
    function go(n) {
      i = (n + slides.length) % slides.length;
      track.style.transform = 'translateX(-' + (i * 100) + '%)';
      for (var d = 0; d < dots.length; d++) dots[d].className = d === i ? 'on' : '';
    }
    function auto() { stop(); timer = setInterval(function () { go(i + 1); }, 6000); }
    function stop() { if (timer) clearInterval(timer); timer = null; }
    document.getElementById('dcNext').addEventListener('click', function () { go(i + 1); auto(); });
    document.getElementById('dcPrev').addEventListener('click', function () { go(i - 1); auto(); });
    for (var d = 0; d < dots.length; d++) {
      (function (n) { dots[n].addEventListener('click', function () { go(n); auto(); }); })(d);
    }
    var x0 = null;
    slider.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; stop(); }, { passive: true });
    slider.addEventListener('touchend', function (e) {
      if (x0 === null) return;
      var dx = e.changedTouches[0].clientX - x0;
      if (Math.abs(dx) > 40) go(dx < 0 ? i + 1 : i - 1);
      x0 = null; auto();
    }, { passive: true });
    slider.addEventListener('mouseenter', stop);
    slider.addEventListener('mouseleave', auto);
    auto();
  })();
  </script>
  `;
  return publicLayout({
    title: 'Stop chasing clients for documents',
    description: `${NAME} collects documents, answers and signatures from your clients through one no-login link, with automatic email and WhatsApp reminders. Flat $${config.PRICE_MONTHLY_USD}/month for bookkeepers.`,
    body,
  });
}

function pricingPage() {
  const body = `
  <section><div class="pwrap">
    <p class="kicker center">Pricing</p>
    <h1 class="center">One flat plan. No surprises in tax season.</h1>
    <p class="lede center narrow">No per-request metering, no per-client pricing, no tier that jumps
    exactly when you get busy. Start free, upgrade when your client list grows.</p>
    ${publicPricingCards()}

    <div class="feat" style="padding-top:44px">
      <div>
        <h3>Why flat?</h3>
        <p class="muted">Most document-collection tools charge by how many requests you have open at
        once, so your bill rises in the months you can least afford surprises. Practice-management
        suites price per active client and start at four figures a year. ${esc(NAME)} charges
        $${config.PRICE_MONTHLY_USD} a month, or $${config.PRICE_YEARLY_USD} a year, no matter how
        many clients or requests you run.</p>
        <ul>
          <li>WhatsApp reminders included, not sold as credits</li>
          <li>Every feature on every plan, no feature tiers</li>
          <li>Cancel anytime; the free plan keeps working</li>
        </ul>
      </div>
      <div class="vis">
        <table class="ctable">
          <thead><tr><th></th><th class="us">${esc(NAME)}</th><th>Metered tools</th></tr></thead>
          <tbody>
            <tr><th class="rowh">10 clients, quiet month</th><td class="us">$${config.PRICE_MONTHLY_USD}</td><td>Base plan</td></tr>
            <tr><th class="rowh">40 clients, tax season</th><td class="us">Still $${config.PRICE_MONTHLY_USD}</td><td>Higher tier or overage</td></tr>
            <tr><th class="rowh">Requests open at once</th><td class="us">Unlimited</td><td>Capped by plan</td></tr>
          </tbody>
        </table>
      </div>
    </div>

    <p class="center muted" style="max-width:720px;margin:26px auto 0">Paid checkout opens at launch.
    Sign up free today and you join at this launch pricing when it opens. Questions about pricing?
    Email us at <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a>.</p>
    <p class="center" style="margin-top:22px"><a class="p-btn" href="/signup">Start free</a></p>
  </div></section>`;
  return publicLayout({
    title: 'Pricing',
    description: `${NAME} pricing: free for your first ${config.FREE_CLIENT_LIMIT} clients, then $${config.PRICE_MONTHLY_USD}/month flat with no per-request limits.`,
    body,
  });
}

function termsPage() {
  const body = `
  <section><div class="pwrap">
    <p class="kicker center">Legal</p>
    <h1 class="center">Terms of Service</h1>
    <p class="lede center narrow">The plain-English terms for using ${esc(NAME)}. Last updated December 2026.</p>
    <div class="legal">
      <h2>What ${esc(NAME)} is</h2>
      <p>${esc(NAME)} is a tool for bookkeepers and accounting firms to request, collect and organise
      documents, answers and electronic signatures from their clients through private links, with
      automatic reminders. We provide the software; the bookkeeping work itself is yours.</p>
      <h2>Your account</h2>
      <p>You are responsible for your account, your password and everything done under it. Give us an
      email address you control, because reminders, notifications and account messages go there.
      You must be old enough to enter a contract in your country.</p>
      <h2>Your clients and their files</h2>
      <p>Files, answers and signatures your clients send through your links belong to you and your
      clients, not to us. You are responsible for having the right to ask for and hold them, and for
      handling them in line with the privacy laws that apply to your practice. Only send requests to
      people who are actually your clients or prospects.</p>
      <h2>Acceptable use</h2>
      <p>Do not use ${esc(NAME)} to send spam or misleading requests, to collect documents you have no
      right to, to upload malware, or to break the law. We may suspend accounts that do.</p>
      <h2>Plans and billing</h2>
      <p>The free plan covers up to ${config.FREE_CLIENT_LIMIT} clients. Pro is $${config.PRICE_MONTHLY_USD}
      per month or $${config.PRICE_YEARLY_USD} per year, flat, with no per-request charges. Paid checkout
      opens at launch; until then no card is taken and nothing is charged. When paid plans open, prices
      for existing users will not change without notice by email first.</p>
      <h2>Availability</h2>
      <p>We work to keep ${esc(NAME)} available and your files stored safely, but we do not promise
      uninterrupted service. Keep your own copies of anything critical, as you would with any software.</p>
      <h2>Liability</h2>
      <p>To the extent the law allows, our liability for anything arising from your use of ${esc(NAME)}
      is limited to the amount you paid us in the twelve months before the claim. Nothing in these
      terms removes liability that cannot legally be removed.</p>
      <h2>Changes and contact</h2>
      <p>We may update these terms; material changes will be announced by email before they take effect.
      Questions: <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a>.</p>
    </div>
  </div></section>`;
  return publicLayout({ title: 'Terms of Service', body });
}

function privacyPage() {
  const body = `
  <section><div class="pwrap">
    <p class="kicker center">Legal</p>
    <h1 class="center">Privacy Policy</h1>
    <p class="lede center narrow">What ${esc(NAME)} collects, why, and what we never do with it. Last updated December 2026.</p>
    <div class="legal">
      <h2>What we collect</h2>
      <p><strong>Account data:</strong> your name or firm name, email address and a securely hashed password.</p>
      <p><strong>Client data you enter:</strong> your clients' names, email addresses and phone numbers,
      so requests and reminders can be sent to them.</p>
      <p><strong>Content:</strong> the files, typed answers and signatures your clients submit through
      your links, plus the checklist and note text you create.</p>
      <p><strong>Basic technical data:</strong> the times requests are created, reminders are sent and
      items are received, so the product can show progress and stop reminders when work is complete.</p>
      <h2>Why we collect it</h2>
      <p>Only to run the product: sending your links and reminders, storing your files, showing you what
      has arrived, and keeping accounts secure. We do not collect data to build advertising profiles.</p>
      <h2>What we never do</h2>
      <p>We never sell your data or your clients' data. We never read client files to train models or
      for marketing. Your clients' documents are not used for anything except delivering them to you.</p>
      <h2>Where it is stored and who processes it</h2>
      <p>Data is stored with our cloud hosting, database, file-storage and email-delivery providers,
      who process it on our behalf under their own security terms. Reminder messages are delivered
      through email, and through WhatsApp where that channel is connected.</p>
      <h2>Cookies</h2>
      <p>${esc(NAME)} uses a single session cookie to keep you logged in. Client upload links use no
      tracking cookies. We run no advertising trackers on client pages.</p>
      <h2>Your choices</h2>
      <p>You can download your clients' files at any time from inside the product. To export or delete
      your account data, or to ask what we hold, email
      <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a> and we will act on it. Deleting your
      account deletes your clients, requests and stored files.</p>
      <h2>Changes and contact</h2>
      <p>If this policy changes materially, we will say so by email before the change takes effect.
      Privacy questions: <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a>.</p>
    </div>
  </div></section>`;
  return publicLayout({ title: 'Privacy Policy', body });
}

// --- auth --------------------------------------------------------------------

function loginPage(error) {
  const body = `
  <div class="card" style="max-width:440px;margin:30px auto">
    <h1>Log in</h1>
    ${error ? `<div class="error">${esc(error)}</div>` : ''}
    <form method="post" action="/login">
      <label for="email">Email</label>
      <input type="email" id="email" name="email" required autocomplete="email">
      <label for="password">Password</label>
      <input type="password" id="password" name="password" required autocomplete="current-password">
      <p style="margin-top:18px"><button class="btn" type="submit">Log in</button></p>
    </form>
    <p class="muted">No account yet? <a href="/signup">Sign up free</a></p>
  </div>`;
  return layout({ title: 'Log in', body });
}

function signupPage(error) {
  const body = `
  <div class="card" style="max-width:440px;margin:30px auto">
    <h1>Create your account</h1>
    <p class="muted">Free for your first ${config.FREE_CLIENT_LIMIT} clients. No card needed.</p>
    ${error ? `<div class="error">${esc(error)}</div>` : ''}
    <form method="post" action="/signup">
      <label for="email">Work email</label>
      <input type="email" id="email" name="email" required autocomplete="email">
      <label for="firm_name">Firm name (shown to your clients)</label>
      <input type="text" id="firm_name" name="firm_name" autocomplete="organization">
      <label for="password">Password</label>
      <input type="password" id="password" name="password" required minlength="8" autocomplete="new-password">
      <p style="margin-top:18px"><button class="btn" type="submit">Create account</button></p>
    </form>
    <p class="muted">Already have an account? <a href="/login">Log in</a></p>
  </div>`;
  return layout({ title: 'Sign up', body });
}

// --- dashboard ---------------------------------------------------------------

// An item counts as done when a file item has a live upload, a
// question item has a typed answer, or a signature item is signed
// (accepted counts for all three). Mirrors db.itemSatisfied; views
// stay free of a db import.
function itemDone(item) {
  return (
    item.status === 'uploaded' ||
    item.status === 'accepted' ||
    item.status === 'answered' ||
    item.status === 'signed'
  );
}

function progressCell(items) {
  const total = items.length;
  const done = items.filter(itemDone).length;
  const pct = total ? Math.round((done / total) * 100) : 0;
  return `<div class="progress"><div style="width:${pct}%"></div></div>
    <span class="muted">${done}/${total} in</span>`;
}

function dashboardPage({ user, rows, filter }) {
  const filters = [
    ['all', 'All'],
    ['open', 'Pending'],
    ['complete', 'Complete'],
  ]
    .map(
      ([key, label]) =>
        `<a class="btn small ${filter === key ? '' : 'secondary'}" href="/dashboard?status=${key}">${label}</a>`
    )
    .join(' ');
  const tableRows = rows
    .map(({ request, client, items }) => {
      const missing = items
        .filter((i) => i.status === 'pending' || i.status === 'sent_back')
        .map((i) => esc(i.label))
        .join(', ');
      return `<tr>
        <td><a href="/requests/${request.id}">${esc(request.title)}</a><br>
          <span class="muted">${esc(client ? client.name : '')} · ${fmtDate(request.created_at)}${request.recurring ? ' · monthly' : ''}</span></td>
        <td>${progressCell(items)}</td>
        <td class="rt-chipcell"><span class="chip ${request.status}">${request.status === 'complete' ? 'Complete' : 'Pending'}</span></td>
        <td class="muted" data-label="Still missing">${missing || 'Nothing missing'}</td>
      </tr>`;
    })
    .join('');
  const body = `
  <h1>Dashboard</h1>
  <p class="muted">${esc(user.firm_name || user.email)} · Plan: ${user.plan === 'pro' ? 'Pro' : 'Free'}</p>
  <p>${filters} &nbsp; <a class="btn small" href="/requests/new">+ New request</a></p>
  <div class="card">
    ${
      rows.length
        ? `<table class="rtable rt-float"><tr class="rt-head"><th>Request</th><th>Progress</th><th>Status</th><th>Still missing</th></tr>${tableRows}</table>`
        : `<p>No requests yet. <a href="/requests/new">Create your first document request</a> and send the link to a client.</p>`
    }
  </div>`;
  return layout({ title: 'Dashboard', user, body });
}

// --- clients -----------------------------------------------------------------

function tagChips(tags) {
  return (tags || []).map((t) => `<span class="tag">${esc(t)}</span>`).join('');
}

// rows: [{ client, tags, openCount, lastActivity }] already filtered
// by the handler (search / status / tag / archived toggle).
function clientsPage({ user, rows, error, notice, filters, allTags, totalCount }) {
  const f = filters || { q: '', status: 'all', tag: '', showArchived: false };
  const tableRows = rows
    .map(({ client: c, tags, openCount, lastActivity }) => `<tr>
        <td><a href="/clients/${c.id}"><strong>${esc(c.name)}</strong></a><br>${tagChips(tags)}</td>
        <td class="rt-chipcell"><span class="chip ${esc(c.status || 'active')}">${esc(c.status || 'active')}</span></td>
        <td>${esc(c.email || '')}${c.email && c.whatsapp ? '<br>' : ''}${esc(c.whatsapp || '')}</td>
        <td data-label="Requests">${openCount} open</td>
        <td class="muted" data-label="Last activity">${lastActivity ? fmtDate(lastActivity) : 'No activity yet'}</td>
        <td class="rt-actions">
          <a class="btn small secondary" href="/clients/${c.id}">Open</a>
          <a class="btn small secondary" href="/requests/new?client_id=${c.id}">New request</a>
        </td>
      </tr>`)
    .join('');
  const statusOptions = ['all', 'active', 'paused', 'archived']
    .map(
      (s) =>
        `<option value="${s}" ${f.status === s ? 'selected' : ''}>${s === 'all' ? 'All statuses' : s[0].toUpperCase() + s.slice(1)}</option>`
    )
    .join('');
  const tagOptions = ['<option value="">All tags</option>']
    .concat(
      (allTags || []).map(
        (t) => `<option value="${esc(t)}" ${f.tag === t ? 'selected' : ''}>${esc(t)}</option>`
      )
    )
    .join('');
  const atLimit = user.plan !== 'pro' && totalCount >= config.FREE_CLIENT_LIMIT;
  const body = `
  <h1>Clients</h1>
  ${error ? `<div class="error">${esc(error)}</div>` : ''}
  ${notice ? `<div class="notice">${esc(notice)}</div>` : ''}
  <div class="card">
    <form method="get" action="/clients" class="filterbar">
      <div class="f"><label for="q">Search</label>
        <input type="text" id="q" name="q" value="${esc(f.q)}" placeholder="Name or email"></div>
      <div class="f"><label for="status">Status</label>
        <select id="status" name="status">${statusOptions}</select></div>
      <div class="f"><label for="tag">Tag</label>
        <select id="tag" name="tag">${tagOptions}</select></div>
      <div class="f" style="flex:0 1 auto"><label style="font-weight:400">
        <input type="checkbox" name="show_archived" value="1" style="width:auto" ${f.showArchived ? 'checked' : ''}>
        Show archived</label></div>
      <div style="flex:0 1 auto"><button class="btn small" type="submit">Filter</button>
        <a class="btn small secondary" href="/clients">Reset</a></div>
    </form>
  </div>
  <div class="card">
    ${
      rows.length
        ? `<table class="rtable rt-float"><tr class="rt-head"><th>Client</th><th>Status</th><th>Contact</th><th>Requests</th><th>Last activity</th><th></th></tr>${tableRows}</table>`
        : '<p>No clients match. Add a client below, or clear the filters.</p>'
    }
    <p class="muted">${totalCount} client(s)${user.plan !== 'pro' ? ` on the Free plan (limit ${config.FREE_CLIENT_LIMIT}). <a href="/billing">Upgrade to Pro</a> for unlimited clients.` : ''}</p>
  </div>
  <div class="card">
    <h2>Add a client</h2>
    ${
      atLimit
        ? `<p>You have reached the Free plan limit of ${config.FREE_CLIENT_LIMIT} clients. <a href="/billing">Upgrade to Pro ($${config.PRICE_MONTHLY_USD}/mo)</a> to add unlimited clients.</p>`
        : `<form method="post" action="/clients">
            <label for="name">Client name</label>
            <input type="text" id="name" name="name" required>
            <label for="email">Email (for reminders)</label>
            <input type="email" id="email" name="email">
            <label for="whatsapp">WhatsApp number (with country code, for reminders)</label>
            <input type="tel" id="whatsapp" name="whatsapp" placeholder="+1 555 123 4567">
            <p style="margin-top:16px"><button class="btn" type="submit">Add client</button></p>
          </form>`
    }
  </div>`;
  return layout({ title: 'Clients', user, body });
}

// The CRM client detail page: contact card, tags, internal notes,
// stats strip and the activity timeline. Notes are bookkeeper-only;
// nothing on this page is ever shown to the client.
function clientDetailPage({ user, client, tags, notes, timeline, stats, notice }) {
  const statusOptions = ['active', 'paused', 'archived']
    .map(
      (s) =>
        `<option value="${s}" ${client.status === s ? 'selected' : ''}>${s[0].toUpperCase() + s.slice(1)}</option>`
    )
    .join('');
  const channelOptions = [
    ['email', 'Email'],
    ['whatsapp', 'WhatsApp'],
  ]
    .map(
      ([v, label]) =>
        `<option value="${v}" ${client.preferred_channel === v ? 'selected' : ''}>${label}</option>`
    )
    .join('');
  const tagRow = (tags || [])
    .map(
      (t) => `<span class="tag">${esc(t)}<form method="post" action="/clients/${client.id}/tags/remove">
        <input type="hidden" name="tag" value="${esc(t)}">
        <button type="submit" title="Remove tag" aria-label="Remove tag ${esc(t)}">&times;</button></form></span>`
    )
    .join('');
  const noteCards = (notes || [])
    .map(
      (n) => `<div class="card" style="margin:10px 0">
        <div style="white-space:pre-wrap">${esc(n.body)}</div>
        <p class="muted" style="margin:8px 0 0">Added ${fmtDateTime(n.created_at)}${
          n.updated_at && n.updated_at !== n.created_at ? ` · edited ${fmtDateTime(n.updated_at)}` : ''
        }</p>
        <details style="margin-top:8px">
          <summary>Edit note</summary>
          <form method="post" action="/clients/${client.id}/notes/${n.id}/edit">
            <textarea name="body" required>${esc(n.body)}</textarea>
            <p style="margin-top:8px"><button class="btn small" type="submit">Save note</button></p>
          </form>
        </details>
        <form method="post" action="/clients/${client.id}/notes/${n.id}/delete" onsubmit="return confirm('Delete this note?')" style="margin-top:6px">
          <button class="btn small danger" type="submit">Delete note</button>
        </form>
      </div>`
    )
    .join('');
  const timelineRows = (timeline || [])
    .map(
      (e) => `<li><span class="when">${fmtDate(e.at)}</span>${esc(e.text)}</li>`
    )
    .join('');
  const body = `
  <p><a href="/clients">&larr; All clients</a></p>
  <h1>${esc(client.name)}</h1>
  <p><span class="chip ${esc(client.status || 'active')}">${esc(client.status || 'active')}</span> ${tagChips(tags)}</p>
  ${notice ? `<div class="notice">${esc(notice)}</div>` : ''}
  <div class="stats">
    <div class="stat"><div class="n">${stats.total}</div><div class="l">Total requests</div></div>
    <div class="stat"><div class="n">${stats.completed}</div><div class="l">Completed</div></div>
    <div class="stat"><div class="n">${stats.open}</div><div class="l">Currently open</div></div>
    <div class="stat"><div class="n" style="font-size:17px;padding-top:6px">${stats.lastActivity ? fmtDate(stats.lastActivity) : 'None yet'}</div><div class="l">Last activity</div></div>
  </div>
  <p><a class="btn small" href="/requests/new?client_id=${client.id}">+ New request for this client</a></p>
  <div class="card">
    <h2 style="margin-top:0">Contact and record</h2>
    <form method="post" action="/clients/${client.id}/update">
      <label for="name">Client name</label>
      <input type="text" id="name" name="name" required value="${esc(client.name)}">
      <label for="email">Email (for reminders)</label>
      <input type="email" id="email" name="email" value="${esc(client.email || '')}">
      <label for="whatsapp">WhatsApp number (with country code, for reminders)</label>
      <input type="tel" id="whatsapp" name="whatsapp" value="${esc(client.whatsapp || '')}" placeholder="+1 555 123 4567">
      <label for="preferred_channel">Preferred contact channel</label>
      <select id="preferred_channel" name="preferred_channel">${channelOptions}</select>
      <label for="status">Status</label>
      <select id="status" name="status">${statusOptions}</select>
      <p style="margin-top:16px"><button class="btn" type="submit">Save changes</button></p>
    </form>
    <form method="post" action="/clients/${client.id}/delete" onsubmit="return confirm('Delete this client? Their requests stay, but the client record and its notes are removed.')" style="margin-top:10px">
      <button class="btn small danger" type="submit">Delete client</button>
    </form>
  </div>
  <div class="card">
    <h2 style="margin-top:0">Tags</h2>
    <p>${tagRow || '<span class="muted">No tags yet.</span>'}</p>
    <form method="post" action="/clients/${client.id}/tags/add" class="inline">
      <input type="text" name="tag" placeholder="e.g. VIP, slow payer, monthly" required style="max-width:280px">
      <button class="btn small secondary" type="submit">Add tag</button>
    </form>
  </div>
  <div class="card">
    <h2 style="margin-top:0">Notes (private, never shown to the client)</h2>
    <form method="post" action="/clients/${client.id}/notes">
      <textarea name="body" required placeholder="e.g. Prefers WhatsApp after 5pm. Chased twice about March receipts."></textarea>
      <p style="margin-top:8px"><button class="btn small" type="submit">Add note</button></p>
    </form>
    ${noteCards}
  </div>
  <div class="card">
    <h2 style="margin-top:0">Activity</h2>
    ${
      timeline && timeline.length
        ? `<ul class="timeline">${timelineRows}</ul>`
        : '<p class="muted">No activity yet. Create a request for this client and everything that happens will show here.</p>'
    }
  </div>`;
  return layout({ title: client.name, user, body });
}

// --- templates ---------------------------------------------------------------

function templatesPage({ user, templates }) {
  const cards = templates
    .map(({ template, items }) => {
      const list = items
        .map(
          (i) =>
            `<li>${esc(i.label)}${
              i.item_type === 'question'
                ? ` <span class="muted">(question${i.answer_kind === 'long' ? ', long answer' : ''})</span>`
                : i.item_type === 'signature'
                  ? ' <span class="muted">(e-signature)</span>'
                  : ''
            }</li>`
        )
        .join('');
      const del = template.is_builtin
        ? '<span class="chip uploaded">Built in</span>'
        : `<form class="inline" method="post" action="/templates/${template.id}/delete" onsubmit="return confirm('Delete this template?')">
             <button class="btn small danger" type="submit">Delete</button></form>`;
      return `<div class="card">
        <h2 style="margin-top:0">${esc(template.name)}</h2>
        <ul>${list}</ul>
        <a class="btn small" href="/requests/new?template_id=${template.id}">Use this template</a> ${del}
      </div>`;
    })
    .join('');
  const body = `
  <h1>Checklist templates</h1>
  <p class="muted">A template is the list of documents and questions you ask for. Use a built-in pack or save your own.</p>
  ${cards}
  <div class="card">
    <h2>Create your own template</h2>
    <form method="post" action="/templates">
      <label for="name">Template name</label>
      <input type="text" id="name" name="name" required placeholder="e.g. New client onboarding">
      <label for="items">Items, one per line</label>
      <textarea id="items" name="items" required placeholder="Bank statements&#10;Receipts&#10;Q: What is your VAT number?&#10;QL: Anything else we should know?&#10;S: Engagement letter"></textarea>
      <p class="muted">Plain lines are documents the client uploads. Start a line with
      <strong>Q:</strong> for a question with a short typed answer, or <strong>QL:</strong> for a
      question with a long answer box. Start a line with <strong>S:</strong> for a document the
      client signs electronically (for example an engagement letter); when you use the template
      you can write or edit the document text before the request is sent.</p>
      <p style="margin-top:16px"><button class="btn" type="submit">Save template</button></p>
    </form>
  </div>`;
  return layout({ title: 'Templates', user, body });
}

// --- requests ----------------------------------------------------------------

function newRequestPage({ user, clients, templates, preselect, error, sigDocs }) {
  const clientOptions = clients
    .map(
      (c) =>
        `<option value="${c.id}" ${preselect.clientId === c.id ? 'selected' : ''}>${esc(c.name)}${c.status && c.status !== 'active' ? ` (${esc(c.status)})` : ''}</option>`
    )
    .join('');
  const templateOptions = templates
    .map(
      (t) =>
        `<option value="${t.id}" ${preselect.templateId === t.id ? 'selected' : ''}>${esc(t.name)}${t.is_builtin ? ' (built in)' : ''}</option>`
    )
    .join('');
  const presetOptions = Object.entries(config.REMINDER_PRESETS)
    .map(([key, preset]) => `<option value="${key}">${esc(preset.label)}</option>`)
    .join('');
  const clientStatusJson = JSON.stringify(
    Object.fromEntries(clients.map((c) => [c.id, c.status || 'active']))
  ).replace(/</g, '\\u003c');
  const sigDocsJson = JSON.stringify(sigDocs || {}).replace(/</g, '\\u003c');
  const body = `
  <h1>New document request</h1>
  ${error ? `<div class="error">${esc(error)}</div>` : ''}
  <div class="card">
    ${
      clients.length === 0
        ? '<p>You need a client first. <a href="/clients">Add a client</a>, then come back.</p>'
        : `<form method="post" action="/requests">
            <label for="client_id">Client</label>
            <select id="client_id" name="client_id" required>${clientOptions}</select>
            <div id="client_warning"></div>
            <label for="template_id">Checklist template</label>
            <select id="template_id" name="template_id" required>${templateOptions}</select>
            <div id="sig_docs"></div>
            <label for="title">Request title</label>
            <input type="text" id="title" name="title" placeholder="e.g. December bookkeeping documents">
            <label for="due_date">Due date (optional)</label>
            <input type="date" id="due_date" name="due_date">
            <p class="muted">Shown to the client and in every reminder as "Due by &hellip;".</p>
            <label for="reminder_preset">Reminder rhythm</label>
            <select id="reminder_preset" name="reminder_preset">${presetOptions}</select>
            <label for="reminder_custom">Custom reminder days (only for the custom rhythm)</label>
            <input type="text" id="reminder_custom" name="reminder_custom" placeholder="e.g. 0,5,10">
            <p class="muted">Days after the request is sent. Day 0 is the first message itself.</p>
            <label style="font-weight:400"><input type="checkbox" name="recurring" value="1" style="width:auto">
              Repeat monthly: a fresh request is created automatically every month</label>
            <p style="margin-top:16px"><button class="btn" type="submit">Create request and get the link</button></p>
            <p class="muted">The client gets one no-login link. The first message goes out straight away,
            then reminders follow the rhythm you picked until everything is in.</p>
          </form>
          <script>
            var CLIENT_STATUS = ${clientStatusJson};
            var SIG_DOCS = ${sigDocsJson};
            var clientSel = document.getElementById('client_id');
            var tplSel = document.getElementById('template_id');
            function refreshClientWarning() {
              var box = document.getElementById('client_warning');
              var status = CLIENT_STATUS[clientSel.value] || 'active';
              if (status === 'paused' || status === 'archived') {
                box.innerHTML = '<div class="error" style="margin-bottom:0">Heads up: this client is marked ' +
                  status + '. You can still create the request, but check the client record if that was not expected.</div>';
              } else {
                box.innerHTML = '';
              }
            }
            function refreshSigDocs() {
              var box = document.getElementById('sig_docs');
              var docs = SIG_DOCS[tplSel.value] || [];
              box.innerHTML = '';
              docs.forEach(function (d) {
                var label = document.createElement('label');
                label.textContent = 'Document to sign: ' + d.label + ' (you can edit this text before sending)';
                var ta = document.createElement('textarea');
                ta.name = 'sig_doc_' + d.itemId;
                ta.value = d.text || '';
                ta.style.minHeight = '180px';
                box.appendChild(label);
                box.appendChild(ta);
              });
            }
            clientSel.addEventListener('change', refreshClientWarning);
            tplSel.addEventListener('change', refreshSigDocs);
            refreshClientWarning();
            refreshSigDocs();
          </script>`
    }
  </div>`;
  return layout({ title: 'New request', user, body });
}

function requestDetailPage({ user, request, client, items, uploadsByItem, signaturesByItem, reminders, link, notice }) {
  const itemRows = items
    .map((item) => {
      const sig = signaturesByItem ? signaturesByItem[item.id] : null;
      const sigBlock =
        item.item_type === 'signature' && sig
          ? `<div style="margin-top:6px">Signed by <strong>${esc(sig.signer_name)}</strong>
             <span class="muted">on ${fmtDateTime(sig.signed_at)}${sig.ip_address ? ` · IP ${esc(sig.ip_address)}` : ''}</span>
             <div style="margin-top:6px">
               <a class="btn small secondary" href="/requests/${request.id}/items/${item.id}/signature">View signature</a>
               <a class="btn small secondary" href="/requests/${request.id}/items/${item.id}/signed-record">Download signed record</a>
             </div>
             <img src="/requests/${request.id}/items/${item.id}/signature" alt="Signature of ${esc(sig.signer_name)}"
               style="max-width:280px;max-height:90px;border:1px solid var(--line);border-radius:6px;margin-top:8px;background:#fff">
           </div>`
          : '';
      const uploads = (uploadsByItem[item.id] || [])
        .map(
          (u) =>
            `<div><a href="/requests/${request.id}/download/${u.id}">${esc(u.original_name)}</a>
             <span class="muted">${fmtSize(u.size)} · ${fmtDate(u.uploaded_at)}</span>${
               u.export_status
                 ? `<br><span class="muted">Google Drive: ${
                     u.export_status === 'exported'
                       ? 'exported'
                       : `export failed${u.export_detail ? ` (${esc(u.export_detail)})` : ''}`
                   }</span>`
                 : ''
             }</div>`
        )
        .join('');
      const answer =
        item.item_type === 'question' && item.answer
          ? `<div class="answerbox" style="margin-top:6px">${esc(item.answer)}</div>`
          : '';
      const reviewable =
        item.status === 'uploaded' || item.status === 'answered' || item.status === 'signed';
      const review = reviewable
        ? `<form class="inline" method="post" action="/requests/${request.id}/items/${item.id}/accept">
               <button class="btn small" type="submit">Accept</button></form>
             <form method="post" action="/requests/${request.id}/items/${item.id}/sendback" style="margin-top:8px">
               <input type="text" name="note" placeholder="Why are you sending this back? e.g. Photo is blurry, please retake" required>
               <button class="btn small danger" type="submit" style="margin-top:6px">Send back</button>
             </form>`
        : item.status === 'accepted'
          ? '<span class="muted">Accepted</span>'
          : item.status === 'sent_back'
            ? `<span class="muted">Sent back${item.review_note ? `: ${esc(item.review_note)}` : ''}</span>`
            : `<span class="muted">${
                item.item_type === 'question'
                  ? 'Waiting for answer'
                  : item.item_type === 'signature'
                    ? 'Waiting for signature'
                    : 'Waiting for upload'
              }</span>`;
      return `<tr>
        <td><strong>${esc(item.label)}</strong>${
          item.item_type === 'question'
            ? ' <span class="chip uploaded">question</span>'
            : item.item_type === 'signature'
              ? ' <span class="chip signed">signature</span>'
              : ''
        }${uploads ? `<div style="margin-top:6px">${uploads}</div>` : ''}${sigBlock}${answer}</td>
        <td><span class="chip ${item.status}">${item.status.replace('_', ' ')}</span></td>
        <td>${review}</td>
      </tr>`;
    })
    .join('');
  const reminderRows = reminders
    .map(
      (r) => `<tr>
        <td>${esc(r.channel)}</td><td data-label="Step">Day ${esc(r.step)}</td><td data-label="Due">${fmtDate(r.due_at)}</td>
        <td class="rt-chipcell"><span class="chip ${r.status === 'sent' ? 'accepted' : r.status === 'skipped' ? 'uploaded' : r.status === 'failed' ? 'sent_back' : 'pending'}">${esc(r.status)}</span></td>
        <td class="muted" data-label="Result">${esc(r.result || '')}</td>
      </tr>`
    )
    .join('');
  const presetLabel =
    (config.REMINDER_PRESETS[request.reminder_preset] || {}).label || 'Standard';
  const body = `
  <h1>${esc(request.title)}</h1>
  <p class="muted">Client: ${esc(client ? client.name : '')} · Created ${fmtDate(request.created_at)}
    · <span class="chip ${request.status}">${request.status === 'complete' ? 'Complete' : 'Pending'}</span>
    ${request.recurring ? ' · Repeats monthly' : ''}
    ${request.due_date ? ` · Due by ${esc(fmtDueDate(request.due_date))}` : ''}</p>
  ${notice ? `<div class="notice">${esc(notice)}</div>` : ''}
  <div class="card">
    <h2 style="margin-top:0">Client upload link</h2>
    <p class="muted">Send this to your client. It works on their phone with no login or account.</p>
    <div class="linkbox">${esc(link)}</div>
    <p class="muted" style="margin-top:12px">Reminder rhythm: ${esc(presetLabel)}</p>
    <form method="post" action="/requests/${request.id}/duedate" style="margin-top:6px">
      <label for="due_date" style="margin-top:0">Due date</label>
      <input type="date" id="due_date" name="due_date" value="${esc(request.due_date || '')}" style="max-width:220px">
      <button class="btn small secondary" type="submit">Save due date</button>
      <span class="muted">Leave empty and save to clear it.</span>
    </form>
    <p style="margin-top:14px">
      <a class="btn secondary small" href="/requests/${request.id}/zip">Download all files (.zip)</a>
      <form class="inline" method="post" action="/requests/${request.id}/delete" onsubmit="return confirm('Delete this request and its uploads?')">
        <button class="btn small danger" type="submit">Delete request</button></form>
    </p>
  </div>
  <div class="card">
    <h2 style="margin-top:0">Checklist</h2>
    <table class="rtable"><tr class="rt-head"><th>Item</th><th>Status</th><th>Review</th></tr>${itemRows}</table>
  </div>
  <div class="card">
    <h2 style="margin-top:0">Reminders</h2>
    ${
      reminders.length
        ? `<table class="rtable rt-float"><tr class="rt-head"><th>Channel</th><th>Step</th><th>Due</th><th>Status</th><th>Result</th></tr>${reminderRows}</table>`
        : '<p class="muted">No reminders scheduled (the client has no email or WhatsApp number on file).</p>'
    }
  </div>`;
  return layout({ title: request.title, user, body });
}

// --- client upload page (no login) --------------------------------------------

// Darken a #rrggbb colour by a fraction (for button hover states).
function shade(hex, fraction) {
  const m = /^#([0-9a-fA-F]{6})$/.exec(hex || '');
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const scale = (v) => Math.max(0, Math.min(255, Math.round(v * (1 - fraction))));
  const r = scale(n >> 16);
  const g = scale((n >> 8) & 0xff);
  const b = scale(n & 0xff);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

function uploadPage({ request, client, firmName, items, uploadsByItem, signaturesByItem, flash, branding }) {
  const total = items.length;
  const done = items.filter(itemDone).length;
  const pct = total ? Math.round((done / total) * 100) : 0;
  const accent =
    branding && /^#[0-9a-fA-F]{6}$/.test(branding.accentColor || '')
      ? branding.accentColor
      : null;
  const headExtra = accent
    ? `<style>.btn{background:${accent}}.btn:hover{background:${shade(accent, 0.18)}}
       header.top{border-top:4px solid ${accent}}</style>`
    : '';
  const logo =
    branding && branding.logoUrl
      ? `<img class="brandlogo" src="${esc(branding.logoUrl)}" alt="${esc(firmName)}">`
      : '';
  const itemCards = items
    .map((item) => {
      const note =
        item.status === 'sent_back' && item.review_note
          ? `<div class="error">Sent back: ${esc(item.review_note)} ${
              item.item_type === 'question'
                ? 'Please answer this one again.'
                : item.item_type === 'signature'
                  ? 'Please sign this one again.'
                  : 'Please upload this one again.'
            }</div>`
          : '';
      if (item.item_type === 'signature') {
        const sig = signaturesByItem ? signaturesByItem[item.id] : null;
        const inner = sig
          ? `<p>Signed by <strong>${esc(sig.signer_name)}</strong> on ${fmtDateTime(sig.signed_at)}.</p>
             <p class="muted">${
               item.status === 'accepted'
                 ? 'Accepted. Thank you, nothing more needed for this item.'
                 : 'Thank you, nothing more needed for this item unless your bookkeeper asks you to sign again.'
             }</p>`
          : `<div class="docbox">${esc(item.document_text || '')}</div>
             <form method="post" action="/u/${request.token}/sign/${item.id}" class="sigform">
               <label for="signer_name_${item.id}">Your full name</label>
               <input type="text" id="signer_name_${item.id}" name="signer_name" required autocomplete="name" placeholder="Type your full name">
               <label>Draw your signature</label>
               <canvas class="sigpad" width="640" height="200"></canvas>
               <p style="margin-top:6px"><button class="btn small secondary sigclear" type="button">Clear</button></p>
               <label style="font-weight:400"><input type="checkbox" name="agree" value="1" class="sigagree" style="width:auto">
                 I agree to sign this document electronically</label>
               <p class="muted" style="font-size:13px">This is a basic electronic signature. It records your name, signature, date and IP address.</p>
               <input type="hidden" name="signature_data" class="sigdata">
               <p style="margin-top:8px"><button class="btn small sigsubmit" type="submit" disabled>Sign document</button></p>
             </form>`;
        return `<div class="card">
          <h2 style="margin-top:0">${esc(item.label)} <span class="chip ${item.status}">${item.status.replace('_', ' ')}</span></h2>
          ${note}${inner}
        </div>`;
      }
      if (item.item_type === 'question') {
        const form =
          item.status === 'accepted'
            ? `<div class="answerbox">${esc(item.answer || '')}</div>
               <p class="muted">Accepted. Thank you, nothing more needed for this item.</p>`
            : `<form method="post" action="/u/${request.token}/answer/${item.id}">
                 ${
                   item.answer_kind === 'long'
                     ? `<textarea name="answer" required placeholder="Type your answer here">${esc(item.answer || '')}</textarea>`
                     : `<input type="text" name="answer" required value="${esc(item.answer || '')}" placeholder="Type your answer here">`
                 }
                 <p style="margin-top:8px"><button class="btn small" type="submit">${
                   item.status === 'answered' ? 'Update answer' : 'Save answer'
                 }</button></p>
               </form>`;
        return `<div class="card">
          <h2 style="margin-top:0">${esc(item.label)} <span class="chip ${item.status}">${item.status.replace('_', ' ')}</span></h2>
          ${note}${form}
        </div>`;
      }
      const uploads = (uploadsByItem[item.id] || [])
        .map((u) => `<div class="muted">Uploaded: ${esc(u.original_name)} (${fmtSize(u.size)})</div>`)
        .join('');
      const form =
        item.status === 'accepted'
          ? '<p class="muted">Accepted. Thank you, nothing more needed for this item.</p>'
          : `<form method="post" action="/u/${request.token}/upload/${item.id}" enctype="multipart/form-data">
               <input type="file" name="file" accept="image/*,.pdf" required>
               <p style="margin-top:8px"><button class="btn small" type="submit">Upload</button></p>
             </form>`;
      return `<div class="card">
        <h2 style="margin-top:0">${esc(item.label)} <span class="chip ${item.status}">${item.status.replace('_', ' ')}</span></h2>
        ${note}${uploads}${form}
      </div>`;
    })
    .join('');
  const body = `
  ${logo}
  <h1>${esc(request.title)}</h1>
  <p class="muted">${esc(firmName)} asked you to send the items below.
  No account or login is needed: pick a file or take a photo for each document, type an answer for each question, and sign where a signature is asked for.${
    request.due_date ? `<br><strong>Due by ${esc(fmtDueDate(request.due_date))}.</strong>` : ''
  }</p>
  ${flash ? `<div class="notice">${esc(flash)}</div>` : ''}
  <div class="card">
    <div class="progress"><div style="width:${pct}%"></div></div>
    <p class="muted" style="margin-bottom:0">${done} of ${total} items received</p>
  </div>
  ${itemCards}
  ${done === total ? '<div class="notice">Everything is in. Thank you!</div>' : ''}
  <script>
    // Signature pads: plain canvas drawing (mouse + touch). A form's
    // Sign button stays disabled until the signer has typed their
    // name, actually drawn something, and ticked the agreement box;
    // on submit the drawing is copied into the hidden field as a PNG
    // data URL.
    document.querySelectorAll('.sigform').forEach(function (form) {
      var canvas = form.querySelector('.sigpad');
      var ctx = canvas.getContext('2d');
      ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#1c2333';
      var nameInput = form.querySelector('input[name=signer_name]');
      var agree = form.querySelector('.sigagree');
      var submit = form.querySelector('.sigsubmit');
      var drawn = false, drawing = false, last = null;
      function refresh() {
        submit.disabled = !(drawn && agree.checked && nameInput.value.trim().length > 1);
      }
      function pos(e) {
        var r = canvas.getBoundingClientRect();
        return {
          x: (e.clientX - r.left) * (canvas.width / r.width),
          y: (e.clientY - r.top) * (canvas.height / r.height)
        };
      }
      canvas.addEventListener('pointerdown', function (e) {
        drawing = true; last = pos(e);
        if (canvas.setPointerCapture) canvas.setPointerCapture(e.pointerId);
        e.preventDefault();
      });
      canvas.addEventListener('pointermove', function (e) {
        if (!drawing) return;
        var p = pos(e);
        ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(p.x, p.y); ctx.stroke();
        last = p; drawn = true; refresh();
      });
      ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (ev) {
        canvas.addEventListener(ev, function () { drawing = false; });
      });
      form.querySelector('.sigclear').addEventListener('click', function () {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        drawn = false; refresh();
      });
      nameInput.addEventListener('input', refresh);
      agree.addEventListener('change', refresh);
      form.addEventListener('submit', function () {
        form.querySelector('.sigdata').value = canvas.toDataURL('image/png');
      });
      refresh();
    });
  </script>`;
  return layout({ title: request.title, body, headExtra });
}

// --- settings + billing --------------------------------------------------------

function settingsPage({ user, saved, error, drive }) {
  const accent = /^#[0-9a-fA-F]{6}$/.test(user.accent_color || '')
    ? user.accent_color
    : config.DEFAULT_ACCENT;
  const swatches = config.ACCENT_PRESETS.map(
    (c) =>
      `<button type="button" class="swatch ${c === accent ? 'sel' : ''}" style="background:${c}" data-color="${c}" aria-label="Accent colour ${c}"></button>`
  ).join('');
  const logoPreview = user.logo_rel_path
    ? `<p><img class="brandlogo" src="/brand/logo/${user.id}" alt="Your logo"></p>`
    : '<p class="muted">No logo uploaded yet.</p>';
  let driveCard;
  if (!drive || !drive.configured) {
    driveCard = `<div class="card">
      <h2 style="margin-top:0">Google Drive export</h2>
      <p class="muted">Drive export is not configured yet. Once it is switched on for this
      ${esc(NAME)} deployment, you will be able to connect your Google Drive here and have every
      client file copied there automatically.</p>
    </div>`;
  } else if (drive.connected) {
    driveCard = `<div class="card">
      <h2 style="margin-top:0">Google Drive export</h2>
      <p>Connected${drive.accountEmail ? ` as <strong>${esc(drive.accountEmail)}</strong>` : ''}.
      Client files are copied to a <strong>DocChase</strong> folder in your Drive as they arrive.</p>
      <form method="post" action="/settings/drive/disconnect" onsubmit="return confirm('Disconnect Google Drive? Files already exported stay in your Drive.')">
        <button class="btn secondary" type="submit">Disconnect Drive</button>
      </form>
    </div>`;
  } else {
    driveCard = `<div class="card">
      <h2 style="margin-top:0">Google Drive export</h2>
      <p class="muted">Connect your Google Drive and every file your clients upload is copied to a
      <strong>DocChase</strong> folder in your Drive automatically, organised by client and request.</p>
      <p><a class="btn" href="/settings/drive/connect">Connect Google Drive</a></p>
    </div>`;
  }
  const body = `
  <h1>Settings</h1>
  ${saved ? '<div class="notice">Settings saved.</div>' : ''}
  ${error ? `<div class="error">${esc(error)}</div>` : ''}
  <div class="card">
    <h2 style="margin-top:0">Your firm</h2>
    <form method="post" action="/settings" enctype="multipart/form-data">
      <label for="firm_name">Firm name</label>
      <input type="text" id="firm_name" name="firm_name" value="${esc(user.firm_name || '')}" placeholder="e.g. Bright Books LLC">
      <p class="muted">This name appears on your clients' upload pages and in reminder messages.</p>
      <label>Logo (shown on client pages and in emails)</label>
      ${logoPreview}
      <input type="file" name="logo" accept=".png,.jpg,.jpeg,.svg,.webp">
      <p class="muted">PNG, JPG, SVG or WebP, up to 2 MB. Leave empty to keep the current logo.</p>
      <label>Accent colour (client page buttons and email header)</label>
      <div class="swatches">${swatches}</div>
      <input type="text" id="accent_color" name="accent_color" value="${esc(accent)}" pattern="#[0-9a-fA-F]{6}" placeholder="#2f5cff" style="max-width:160px">
      <label>Email</label>
      <input type="email" value="${esc(user.email)}" disabled>
      <p style="margin-top:16px"><button class="btn" type="submit">Save</button></p>
    </form>
    <script>
      document.querySelectorAll('.swatch').forEach(function (b) {
        b.addEventListener('click', function () {
          document.getElementById('accent_color').value = b.getAttribute('data-color');
          document.querySelectorAll('.swatch').forEach(function (x) { x.classList.remove('sel'); });
          b.classList.add('sel');
        });
      });
    </script>
  </div>
  ${driveCard}`;
  return layout({ title: 'Settings', user, body });
}

function billingPage({ user, checkout }) {
  let upgrade = '';
  if (user.plan === 'pro') {
    upgrade = `<div class="notice">You are on Pro. ${
      user.paddle_subscription_status ? `Subscription status: ${esc(user.paddle_subscription_status)}.` : ''
    }</div>`;
  } else if (checkout) {
    const buttons = [];
    if (checkout.priceMonthly) {
      buttons.push(
        `<button class="btn" onclick="buy('${esc(checkout.priceMonthly)}')">Upgrade: $${config.PRICE_MONTHLY_USD}/month</button>`
      );
    }
    if (checkout.priceYearly) {
      buttons.push(
        `<button class="btn secondary" onclick="buy('${esc(checkout.priceYearly)}')">Or $${config.PRICE_YEARLY_USD}/year</button>`
      );
    }
    upgrade = `
      <p>${buttons.join(' ')}</p>
      <script src="https://cdn.paddle.com/paddle/paddle.js"></script>
      <script>
        Paddle.Environment.set(${JSON.stringify(checkout.env)});
        Paddle.Setup({ token: ${JSON.stringify(checkout.clientToken)} });
        function buy(priceId) {
          Paddle.Checkout.open({
            items: [{ priceId: priceId, quantity: 1 }],
            customData: { user_id: ${JSON.stringify(String(user.id))} },
            customer: { email: ${JSON.stringify(user.email)} }
          });
        }
      </script>`;
  } else {
    upgrade = `<p class="muted">Pro checkout is being set up. Plans and pricing are shown below;
      checkout opens here as soon as billing is connected.</p>`;
  }
  const body = `
  <h1>Billing</h1>
  <div class="card">
    <p>Current plan: <strong>${user.plan === 'pro' ? 'Pro' : 'Free'}</strong>
    ${user.plan !== 'pro' ? ` · Free includes up to ${config.FREE_CLIENT_LIMIT} clients.` : ''}</p>
    ${upgrade}
  </div>
  ${pricingCards()}`;
  return layout({ title: 'Billing', user, body });
}

module.exports = {
  esc,
  fmtDate,
  fmtDateTime,
  fmtDueDate,
  fmtSize,
  itemDone,
  messagePage,
  landingPage,
  pricingPage,
  termsPage,
  privacyPage,
  loginPage,
  signupPage,
  dashboardPage,
  clientsPage,
  clientDetailPage,
  templatesPage,
  newRequestPage,
  requestDetailPage,
  uploadPage,
  settingsPage,
  billingPage,
};
