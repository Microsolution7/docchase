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
</body>
</html>`;
}

function messagePage({ title, heading, text, user }) {
  return layout({
    title,
    user,
    body: `<div class="card"><h1>${esc(heading)}</h1><p>${esc(text)}</p></div>`,
  });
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

function landingPage() {
  const body = `
  <section class="hero">
    <h1>Stop chasing clients for documents.</h1>
    <p>Every month you email, call and wait while clients sit on the receipts, invoices and bank
    statements you need to close their books. ${esc(NAME)} sends each client one simple link,
    takes uploads from their phone with no login, and reminds them automatically until everything is in.</p>
    <a class="btn" href="/signup">Start free</a>
    <a class="btn secondary" href="/pricing">See pricing</a>
  </section>

  <div class="grid3">
    <div class="card"><h2>One link, no login</h2>
      <p>Clients will not log into portals, and the clients you chase are exactly the ones who ignore them.
      Your client opens one link, sees a short checklist, and uploads photos or PDFs straight from their phone.</p></div>
    <div class="card"><h2>Reminders that send themselves</h2>
      <p>Polite reminders go out by email and WhatsApp on a rhythm you pick, from a gentle monthly
      nudge to a tax-season countdown, and stop the moment the last document arrives.
      No more spreadsheet of who owes you what.</p></div>
    <div class="card"><h2>WhatsApp-first</h2>
      <p>Content Snare charges $35 to $119 a month, meters your active requests, and still has no
      WhatsApp reminders. ${esc(NAME)} is $${config.PRICE_MONTHLY_USD} a month flat, unlimited requests,
      with WhatsApp reminders built in, because that is where clients actually reply.</p></div>
  </div>

  <h2>How it works</h2>
  <div class="card">
    <p><strong>1.</strong> Pick a checklist: one of the built-in packs (monthly bookkeeping, payroll, year-end, onboarding and more) or your own template, mixing documents with questions the client answers in text.</p>
    <p><strong>2.</strong> Send your client their link. They upload from their phone, no account, no password.</p>
    <p><strong>3.</strong> Watch one dashboard: who is complete, who is pending, and exactly which items are missing.</p>
    <p><strong>4.</strong> Accept each document, or send it back with a note. Set monthly requests to repeat on their own.</p>
  </div>

  <h2>Pricing</h2>
  ${pricingCards()}
  `;
  return layout({ title: 'Stop chasing clients for documents', body });
}

function pricingPage() {
  const body = `
  <h1>Pricing</h1>
  <p class="muted">One flat plan. No per-request metering, no tax-season tier jumps, no surprises.</p>
  ${pricingCards()}
  <div class="card">
    <h2>Why flat?</h2>
    <p>Document collection tools like Content Snare charge by how many requests you have open at once,
    so your bill jumps exactly when tax season gets busy. ${esc(NAME)} charges $${config.PRICE_MONTHLY_USD}
    a month (or $${config.PRICE_YEARLY_USD} a year) no matter how many clients or requests you run,
    and WhatsApp reminders are included rather than sold back to you as credits.</p>
  </div>`;
  return layout({ title: 'Pricing', body });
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
        <td><span class="chip ${request.status}">${request.status === 'complete' ? 'Complete' : 'Pending'}</span></td>
        <td class="muted">${missing || 'Nothing missing'}</td>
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
        ? `<table><tr><th>Request</th><th>Progress</th><th>Status</th><th>Still missing</th></tr>${tableRows}</table>`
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
        <td><span class="chip ${esc(c.status || 'active')}">${esc(c.status || 'active')}</span></td>
        <td>${esc(c.email || '')}${c.email && c.whatsapp ? '<br>' : ''}${esc(c.whatsapp || '')}</td>
        <td>${openCount} open</td>
        <td class="muted">${lastActivity ? fmtDate(lastActivity) : 'No activity yet'}</td>
        <td>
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
        ? `<table><tr><th>Client</th><th>Status</th><th>Contact</th><th>Requests</th><th>Last activity</th><th></th></tr>${tableRows}</table>`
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
        <td>${esc(r.channel)}</td><td>Day ${esc(r.step)}</td><td>${fmtDate(r.due_at)}</td>
        <td><span class="chip ${r.status === 'sent' ? 'accepted' : r.status === 'skipped' ? 'uploaded' : r.status === 'failed' ? 'sent_back' : 'pending'}">${esc(r.status)}</span></td>
        <td class="muted">${esc(r.result || '')}</td>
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
    <table><tr><th>Item</th><th>Status</th><th>Review</th></tr>${itemRows}</table>
  </div>
  <div class="card">
    <h2 style="margin-top:0">Reminders</h2>
    ${
      reminders.length
        ? `<table><tr><th>Channel</th><th>Step</th><th>Due</th><th>Status</th><th>Result</th></tr>${reminderRows}</table>`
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
