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
  input[type=text], input[type=email], input[type=password], input[type=tel], select, textarea {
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
  .chip.accepted { background:#ecfdf3; color:var(--ok); }
  .chip.sent_back { background:#fef3f2; color:var(--bad); }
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

function layout({ title, user, body, wide }) {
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
      <p>Polite reminders go out on day 0, 3, 5 and 7 by email and WhatsApp, and stop the moment the
      last document arrives. No more spreadsheet of who owes you what.</p></div>
    <div class="card"><h2>WhatsApp-first</h2>
      <p>Content Snare charges $35 to $119 a month, meters your active requests, and still has no
      WhatsApp reminders. ${esc(NAME)} is $${config.PRICE_MONTHLY_USD} a month flat, unlimited requests,
      with WhatsApp reminders built in, because that is where clients actually reply.</p></div>
  </div>

  <h2>How it works</h2>
  <div class="card">
    <p><strong>1.</strong> Pick a checklist: the Monthly Bookkeeping Pack, the Tax Season Pack, or your own template.</p>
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

function progressCell(items) {
  const total = items.length;
  const done = items.filter((i) => i.status === 'uploaded' || i.status === 'accepted').length;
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

function clientsPage({ user, clients, error, notice }) {
  const rows = clients
    .map(
      (c) => `<tr>
        <td><strong>${esc(c.name)}</strong></td>
        <td>${esc(c.email || '')}</td>
        <td>${esc(c.whatsapp || '')}</td>
        <td>
          <a class="btn small secondary" href="/requests/new?client_id=${c.id}">New request</a>
          <form class="inline" method="post" action="/clients/${c.id}/delete" onsubmit="return confirm('Delete this client? Their requests stay, but the client record is removed.')">
            <button class="btn small danger" type="submit">Delete</button>
          </form>
        </td>
      </tr>`
    )
    .join('');
  const atLimit = user.plan !== 'pro' && clients.length >= config.FREE_CLIENT_LIMIT;
  const body = `
  <h1>Clients</h1>
  ${error ? `<div class="error">${esc(error)}</div>` : ''}
  ${notice ? `<div class="notice">${esc(notice)}</div>` : ''}
  <div class="card">
    ${
      clients.length
        ? `<table><tr><th>Name</th><th>Email</th><th>WhatsApp</th><th></th></tr>${rows}</table>`
        : '<p>No clients yet. Add your first client below.</p>'
    }
    <p class="muted">${clients.length} client(s)${user.plan !== 'pro' ? ` on the Free plan (limit ${config.FREE_CLIENT_LIMIT}). <a href="/billing">Upgrade to Pro</a> for unlimited clients.` : ''}</p>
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

// --- templates ---------------------------------------------------------------

function templatesPage({ user, templates }) {
  const cards = templates
    .map(({ template, items }) => {
      const list = items.map((i) => `<li>${esc(i.label)}</li>`).join('');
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
  <p class="muted">A template is the list of documents you ask for. Use a built-in pack or save your own.</p>
  ${cards}
  <div class="card">
    <h2>Create your own template</h2>
    <form method="post" action="/templates">
      <label for="name">Template name</label>
      <input type="text" id="name" name="name" required placeholder="e.g. New client onboarding">
      <label for="items">Documents, one per line</label>
      <textarea id="items" name="items" required placeholder="Bank statements&#10;Receipts&#10;Sales invoices"></textarea>
      <p style="margin-top:16px"><button class="btn" type="submit">Save template</button></p>
    </form>
  </div>`;
  return layout({ title: 'Templates', user, body });
}

// --- requests ----------------------------------------------------------------

function newRequestPage({ user, clients, templates, preselect, error }) {
  const clientOptions = clients
    .map(
      (c) =>
        `<option value="${c.id}" ${preselect.clientId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`
    )
    .join('');
  const templateOptions = templates
    .map(
      (t) =>
        `<option value="${t.id}" ${preselect.templateId === t.id ? 'selected' : ''}>${esc(t.name)}${t.is_builtin ? ' (built in)' : ''}</option>`
    )
    .join('');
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
            <label for="template_id">Checklist template</label>
            <select id="template_id" name="template_id" required>${templateOptions}</select>
            <label for="title">Request title</label>
            <input type="text" id="title" name="title" placeholder="e.g. December bookkeeping documents">
            <label style="font-weight:400"><input type="checkbox" name="recurring" value="1" style="width:auto">
              Repeat monthly: a fresh request is created automatically every month</label>
            <p style="margin-top:16px"><button class="btn" type="submit">Create request and get the link</button></p>
            <p class="muted">The client gets one no-login link. The first message goes out straight away,
            then reminders on days 3, 5 and 7 until everything is in.</p>
          </form>`
    }
  </div>`;
  return layout({ title: 'New request', user, body });
}

function requestDetailPage({ user, request, client, items, uploadsByItem, reminders, link, notice }) {
  const itemRows = items
    .map((item) => {
      const uploads = (uploadsByItem[item.id] || [])
        .map(
          (u) =>
            `<div><a href="/requests/${request.id}/download/${u.id}">${esc(u.original_name)}</a>
             <span class="muted">${fmtSize(u.size)} · ${fmtDate(u.uploaded_at)}</span></div>`
        )
        .join('');
      const review =
        item.status === 'uploaded'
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
              : '<span class="muted">Waiting for upload</span>';
      return `<tr>
        <td><strong>${esc(item.label)}</strong>${uploads ? `<div style="margin-top:6px">${uploads}</div>` : ''}</td>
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
  const body = `
  <h1>${esc(request.title)}</h1>
  <p class="muted">Client: ${esc(client ? client.name : '')} · Created ${fmtDate(request.created_at)}
    · <span class="chip ${request.status}">${request.status === 'complete' ? 'Complete' : 'Pending'}</span>
    ${request.recurring ? ' · Repeats monthly' : ''}</p>
  ${notice ? `<div class="notice">${esc(notice)}</div>` : ''}
  <div class="card">
    <h2 style="margin-top:0">Client upload link</h2>
    <p class="muted">Send this to your client. It works on their phone with no login or account.</p>
    <div class="linkbox">${esc(link)}</div>
    <p style="margin-top:14px">
      <a class="btn secondary small" href="/requests/${request.id}/zip">Download all files (.zip)</a>
      <form class="inline" method="post" action="/requests/${request.id}/delete" onsubmit="return confirm('Delete this request and its uploads?')">
        <button class="btn small danger" type="submit">Delete request</button></form>
    </p>
  </div>
  <div class="card">
    <h2 style="margin-top:0">Checklist</h2>
    <table><tr><th>Document</th><th>Status</th><th>Review</th></tr>${itemRows}</table>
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

function uploadPage({ request, client, firmName, items, uploadsByItem, flash }) {
  const total = items.length;
  const done = items.filter((i) => i.status === 'uploaded' || i.status === 'accepted').length;
  const pct = total ? Math.round((done / total) * 100) : 0;
  const itemCards = items
    .map((item) => {
      const uploads = (uploadsByItem[item.id] || [])
        .map((u) => `<div class="muted">Uploaded: ${esc(u.original_name)} (${fmtSize(u.size)})</div>`)
        .join('');
      const note =
        item.status === 'sent_back' && item.review_note
          ? `<div class="error">Sent back: ${esc(item.review_note)} Please upload this one again.</div>`
          : '';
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
  <h1>${esc(request.title)}</h1>
  <p class="muted">${esc(firmName)} asked you to upload the documents below.
  No account or login is needed: pick a file or take a photo for each item.</p>
  ${flash ? `<div class="notice">${esc(flash)}</div>` : ''}
  <div class="card">
    <div class="progress"><div style="width:${pct}%"></div></div>
    <p class="muted" style="margin-bottom:0">${done} of ${total} documents received</p>
  </div>
  ${itemCards}
  ${done === total ? '<div class="notice">Everything is in. Thank you!</div>' : ''}`;
  return layout({ title: request.title, body });
}

// --- settings + billing --------------------------------------------------------

function settingsPage({ user, saved }) {
  const body = `
  <h1>Settings</h1>
  ${saved ? '<div class="notice">Settings saved.</div>' : ''}
  <div class="card">
    <form method="post" action="/settings">
      <label for="firm_name">Firm name</label>
      <input type="text" id="firm_name" name="firm_name" value="${esc(user.firm_name || '')}" placeholder="e.g. Bright Books LLC">
      <p class="muted">This name appears on your clients' upload pages and in reminder messages.</p>
      <label>Email</label>
      <input type="email" value="${esc(user.email)}" disabled>
      <p style="margin-top:16px"><button class="btn" type="submit">Save</button></p>
    </form>
  </div>`;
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
  fmtSize,
  messagePage,
  landingPage,
  pricingPage,
  loginPage,
  signupPage,
  dashboardPage,
  clientsPage,
  templatesPage,
  newRequestPage,
  requestDetailPage,
  uploadPage,
  settingsPage,
  billingPage,
};
