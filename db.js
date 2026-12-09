// Data layer: one async interface, two backends (same pattern as FormLever).
//
// Backend selection (environment):
//   - DATABASE_URL set (a postgres:// connection string) -> Neon Postgres
//     over its SQL-over-HTTP endpoint (production).
//   - Otherwise -> local SQLite file via Node's built-in node:sqlite, so
//     the app runs locally with zero setup and zero npm dependencies.
//
// Local data (uploaded files, the delivery outbox) lives under DATA_DIR:
// DOCCHASE_DATA_DIR wins; on Vercel /tmp/docchase-data; locally ./data.
const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');

const DATA_DIR =
  process.env.DOCCHASE_DATA_DIR ||
  (process.env.VERCEL ? '/tmp/docchase-data' : path.join(__dirname, 'data'));
fs.mkdirSync(DATA_DIR, { recursive: true });

const now = () => new Date().toISOString();
const newToken = () => crypto.randomBytes(24).toString('hex');

// ---------------------------------------------------------------------------
// Backend primitives: queryAll / queryOne / execute over (sql, args).
// args are positional values for "?" placeholders: string | number | null.
// ---------------------------------------------------------------------------

const DATABASE_URL = process.env.DATABASE_URL || '';
const useNeon = Boolean(DATABASE_URL);

// --- Neon backend (Postgres over HTTP) --------------------------------------
let NEON_ENDPOINT = null;
if (useNeon) {
  const host = new URL(DATABASE_URL).host;
  NEON_ENDPOINT = process.env.NEON_SQL_URL || `https://${host}/sql`;
}

async function neonSql(query, params = []) {
  const res = await fetch(NEON_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Neon-Connection-String': DATABASE_URL,
    },
    body: JSON.stringify({ query, params }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Neon HTTP ${res.status}: ${text.slice(0, 300)}`);
  }
  return res.json();
}

function toPostgresPlaceholders(sql) {
  let i = 0;
  return sql.replace(/\?/g, () => `$${++i}`);
}

function normalizeNeonRow(row) {
  for (const key of Object.keys(row)) {
    const v = row[key];
    if (
      typeof v === 'string' &&
      /^-?\d+$/.test(v) &&
      (key === 'id' || key === 'n' || key.endsWith('_id'))
    ) {
      row[key] = Number(v);
    }
  }
  return row;
}

async function neonQueryAll(sql, args = []) {
  const data = await neonSql(toPostgresPlaceholders(sql), args);
  return (data.rows || []).map(normalizeNeonRow);
}

const ID_TABLES = new Set([
  'users',
  'clients',
  'templates',
  'template_items',
  'requests',
  'request_items',
  'uploads',
  'reminders',
  'payments_log',
  'user_integrations',
]);

async function neonExecute(sql, args = []) {
  let text = sql;
  const insert = text.match(/^\s*insert\s+into\s+([a-z_]+)/i);
  if (insert && ID_TABLES.has(insert[1].toLowerCase()) && !/returning/i.test(text)) {
    text = `${text} RETURNING id`;
  }
  const data = await neonSql(toPostgresPlaceholders(text), args);
  const rows = data.rows || [];
  return {
    changes: data.rowCount != null ? data.rowCount : rows.length,
    lastInsertRowid: rows.length && rows[0].id != null ? Number(rows[0].id) : null,
  };
}

// --- local SQLite backend ---------------------------------------------------
let sqlite = null;
function localDb() {
  if (!sqlite) sqlite = new DatabaseSync(path.join(DATA_DIR, 'docchase.db'));
  return sqlite;
}

async function localQueryAll(sql, args = []) {
  return localDb().prepare(sql).all(...args);
}

async function localExecute(sql, args = []) {
  const info = localDb().prepare(sql).run(...args);
  return {
    changes: Number(info.changes),
    lastInsertRowid: info.lastInsertRowid != null ? Number(info.lastInsertRowid) : null,
  };
}

const queryAll = useNeon ? neonQueryAll : localQueryAll;
const execute = useNeon ? neonExecute : localExecute;

async function queryOne(sql, args = []) {
  const rows = await queryAll(sql, args);
  return rows[0];
}

// ---------------------------------------------------------------------------
// Schema. Same tables and columns on both backends; only the generated-key
// dialect differs. Timestamps stay TEXT holding ISO strings and flags stay
// INTEGER 0/1 on both backends so stored values round-trip identically.
// ---------------------------------------------------------------------------

const ID = useNeon ? 'BIGSERIAL PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
const REF = useNeon ? 'BIGINT' : 'INTEGER';

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id            ${ID},
    email         TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    firm_name     TEXT,
    logo_rel_path      TEXT,
    logo_blob_url      TEXT,
    logo_blob_pathname TEXT,
    logo_content_type  TEXT,
    accent_color  TEXT,
    plan          TEXT NOT NULL DEFAULT 'free',
    paddle_customer_id    TEXT,
    paddle_subscription_id TEXT,
    paddle_subscription_status TEXT,
    created_at    TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token      TEXT PRIMARY KEY,
    user_id    ${REF} NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS clients (
    id         ${ID},
    user_id    ${REF} NOT NULL REFERENCES users(id),
    name       TEXT NOT NULL,
    email      TEXT,
    whatsapp   TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS templates (
    id         ${ID},
    user_id    ${REF} REFERENCES users(id),
    name       TEXT NOT NULL,
    is_builtin INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS template_items (
    id          ${ID},
    template_id ${REF} NOT NULL REFERENCES templates(id),
    label       TEXT NOT NULL,
    item_type   TEXT NOT NULL DEFAULT 'file',
    answer_kind TEXT,
    position    INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS requests (
    id           ${ID},
    user_id      ${REF} NOT NULL REFERENCES users(id),
    client_id    ${REF} NOT NULL REFERENCES clients(id),
    template_id  ${REF} REFERENCES templates(id),
    title        TEXT NOT NULL,
    token        TEXT UNIQUE NOT NULL,
    status       TEXT NOT NULL DEFAULT 'open',
    recurring    INTEGER NOT NULL DEFAULT 0,
    next_run_at  TEXT,
    due_date       TEXT,
    reminder_days  TEXT,
    reminder_preset TEXT,
    created_at   TEXT NOT NULL,
    completed_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS request_items (
    id          ${ID},
    request_id  ${REF} NOT NULL REFERENCES requests(id),
    label       TEXT NOT NULL,
    item_type   TEXT NOT NULL DEFAULT 'file',
    answer_kind TEXT,
    answer      TEXT,
    position    INTEGER NOT NULL DEFAULT 0,
    status      TEXT NOT NULL DEFAULT 'pending',
    review_note TEXT,
    created_at  TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS uploads (
    id            ${ID},
    request_id    ${REF} NOT NULL REFERENCES requests(id),
    item_id       ${REF} NOT NULL REFERENCES request_items(id),
    original_name TEXT NOT NULL,
    stored_name   TEXT NOT NULL,
    rel_path      TEXT NOT NULL,
    blob_url      TEXT,
    blob_pathname TEXT,
    size          INTEGER NOT NULL DEFAULT 0,
    content_type  TEXT,
    export_status TEXT,
    export_detail TEXT,
    uploaded_at   TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS reminders (
    id           ${ID},
    request_id   ${REF} NOT NULL REFERENCES requests(id),
    channel      TEXT NOT NULL,
    step         INTEGER NOT NULL DEFAULT 0,
    due_at       TEXT NOT NULL,
    status       TEXT NOT NULL DEFAULT 'pending',
    result       TEXT,
    created_at   TEXT NOT NULL,
    processed_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS payments_log (
    id              ${ID},
    user_id         ${REF},
    event_type      TEXT NOT NULL,
    paddle_customer_id     TEXT,
    paddle_subscription_id TEXT,
    status          TEXT,
    payload_json    TEXT,
    created_at      TEXT NOT NULL
  )`,
  // Connected third-party accounts per bookkeeper (e.g. Google Drive
  // for automatic file export). One row per (user, provider); the
  // refresh token is the only credential stored.
  `CREATE TABLE IF NOT EXISTS user_integrations (
    id            ${ID},
    user_id       ${REF} NOT NULL REFERENCES users(id),
    provider      TEXT NOT NULL,
    refresh_token TEXT,
    account_email TEXT,
    created_at    TEXT NOT NULL,
    updated_at    TEXT NOT NULL,
    UNIQUE(user_id, provider)
  )`,
];

async function ensureSchema() {
  for (const sql of SCHEMA_STATEMENTS) await execute(sql);
  await ensureUpgradeColumns();
}

// Columns added after the first release. CREATE TABLE IF NOT EXISTS
// does not add columns to a table that already exists, so databases
// created before an upgrade are migrated here. New databases get the
// columns from the CREATE TABLE statements above and every check below
// is a no-op for them.
//   - uploads.blob_url / blob_pathname: permanent cloud storage
//     (Vercel Blob) upgrade.
//   - item_type / answer_kind / answer: question-and-answer checklist
//     items alongside file uploads.
//   - requests.due_date / reminder_days / reminder_preset: customisable
//     reminder schedules and due dates.
//   - users logo + accent_color: client-page branding.
//   - uploads.export_status / export_detail: Google Drive auto-export.
const UPGRADE_COLUMNS = [
  ['uploads', 'blob_url', 'TEXT'],
  ['uploads', 'blob_pathname', 'TEXT'],
  ['uploads', 'export_status', 'TEXT'],
  ['uploads', 'export_detail', 'TEXT'],
  ['template_items', 'item_type', "TEXT NOT NULL DEFAULT 'file'"],
  ['template_items', 'answer_kind', 'TEXT'],
  ['request_items', 'item_type', "TEXT NOT NULL DEFAULT 'file'"],
  ['request_items', 'answer_kind', 'TEXT'],
  ['request_items', 'answer', 'TEXT'],
  ['requests', 'due_date', 'TEXT'],
  ['requests', 'reminder_days', 'TEXT'],
  ['requests', 'reminder_preset', 'TEXT'],
  ['users', 'logo_rel_path', 'TEXT'],
  ['users', 'logo_blob_url', 'TEXT'],
  ['users', 'logo_blob_pathname', 'TEXT'],
  ['users', 'logo_content_type', 'TEXT'],
  ['users', 'accent_color', 'TEXT'],
];

async function ensureUpgradeColumns() {
  if (useNeon) {
    for (const [table, column, type] of UPGRADE_COLUMNS) {
      await execute(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS ${column} ${type}`);
    }
    return;
  }
  const cache = {};
  for (const [table, column, type] of UPGRADE_COLUMNS) {
    if (!cache[table]) {
      const cols = await queryAll(`PRAGMA table_info(${table})`);
      cache[table] = new Set(cols.map((c) => c.name));
    }
    if (!cache[table].has(column)) {
      await execute(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
      cache[table].add(column);
    }
  }
}

// ---------------------------------------------------------------------------
// Built-in checklist templates (user_id NULL, is_builtin 1). Seeded once by
// name so reboots do not duplicate them.
// ---------------------------------------------------------------------------

// Built-in items are written compactly: a plain string is a file-upload
// item; an object { q: 'label', kind: 'short' | 'long' } is a
// question-and-answer item the client types an answer to.
const F = (label) => ({ label, itemType: 'file', answerKind: null });
const Q = (label, kind = 'short') => ({ label, itemType: 'question', answerKind: kind });

const BUILTIN_TEMPLATES = [
  {
    name: 'Monthly Bookkeeping Pack',
    items: [F('Bank statements'), F('Receipts'), F('Sales invoices'), F('Payroll records')],
  },
  {
    name: 'Tax Season Pack',
    items: [F('Photo ID'), F('Income documents'), F('Expense receipts'), F('Previous tax return')],
  },
  {
    name: 'New Client Onboarding Pack',
    items: [
      F('Photo ID'),
      Q('Legal business name (exactly as registered)'),
      F('Signed engagement letter'),
      Q('Previous accountant or bookkeeper (name and contact, or "none")', 'long'),
      Q('Bank details for refunds and payments', 'long'),
      F('Business registration or incorporation document'),
      Q('How do you prefer we contact you: email, phone or WhatsApp?'),
    ],
  },
  {
    name: 'Month-End Close Pack',
    items: [
      F('Bank statements for all accounts'),
      F('Credit card statements'),
      F('Receipts and expense invoices'),
      F('Sales invoices issued this month'),
      Q('Any loans, finance or new assets started this month?', 'long'),
      Q('Anything unusual we should know about this month?', 'long'),
    ],
  },
  {
    name: 'Payroll Pack',
    items: [
      F('Timesheets or hours worked'),
      Q('New starters this period (names, start dates, pay rates)', 'long'),
      Q('Leavers this period (names and last working days)', 'long'),
      Q('Bonuses, overtime or pay changes to apply', 'long'),
      F('Pension or benefits reports'),
    ],
  },
  {
    name: 'Quarterly Sales Tax / VAT Pack',
    items: [
      F('Sales invoices for the quarter'),
      F('Purchase invoices and receipts'),
      F('Bank statements for the quarter'),
      Q('Any sales to customers outside your country this quarter?', 'long'),
      Q('Any large purchases or imports we should know about?', 'long'),
    ],
  },
  {
    name: 'Year-End Pack',
    items: [
      F('Bank statements for the full year'),
      F('Loan and credit card statements (year-end balances)'),
      F('Fixed asset purchase invoices'),
      Q('Stock or inventory count at year end (value, or "not applicable")'),
      Q('Any unpaid customer invoices or bad debts at year end?', 'long'),
      Q('Any changes to the business this year (new owners, new activities, closures)?', 'long'),
    ],
  },
  {
    name: 'Expense Receipts Pack',
    items: [
      F('Receipt photos for this period'),
      F('Mileage log or travel records'),
      F('Meals and entertainment receipts'),
      Q('Any expenses paid personally that the business should repay?', 'long'),
    ],
  },
  {
    name: 'Bank and Card Statements Pack',
    items: [
      F('Main business bank statement'),
      F('Savings or secondary account statement'),
      F('Business credit card statement'),
      Q('Any unexplained transactions we will see on these statements?', 'long'),
    ],
  },
  {
    name: 'Business Tax Return Pack',
    items: [
      F('Year-end financial reports (if you have them)'),
      F('Previous year tax return'),
      F('Payroll year-end summary'),
      F('Sales tax / VAT returns filed this year'),
      Q('Any new income sources or one-off transactions this year?', 'long'),
      Q('Director or owner loans: amounts taken or repaid this year', 'long'),
    ],
  },
];

async function seedBuiltins() {
  for (const tpl of BUILTIN_TEMPLATES) {
    const existing = await queryOne(
      'SELECT * FROM templates WHERE is_builtin = 1 AND name = ?',
      [tpl.name]
    );
    if (existing) continue;
    const info = await execute(
      'INSERT INTO templates (user_id, name, is_builtin, created_at) VALUES (NULL, ?, 1, ?)',
      [tpl.name, now()]
    );
    let pos = 0;
    for (const item of tpl.items) {
      await execute(
        'INSERT INTO template_items (template_id, label, item_type, answer_kind, position) VALUES (?, ?, ?, ?, ?)',
        [info.lastInsertRowid, item.label, item.itemType, item.answerKind, pos++]
      );
    }
  }
}

// ---------------------------------------------------------------------------
// Domain interface. All functions are async on both backends.
// ---------------------------------------------------------------------------

// --- users ---
async function insertUser(email, passwordHash, createdAt) {
  const info = await execute(
    'INSERT INTO users (email, password_hash, created_at) VALUES (?, ?, ?)',
    [email, passwordHash, createdAt]
  );
  return info.lastInsertRowid;
}

async function findUserByEmail(email) {
  return queryOne('SELECT * FROM users WHERE email = ?', [email]);
}

async function findUserById(id) {
  return queryOne('SELECT * FROM users WHERE id = ?', [id]);
}

async function findUserByPaddleCustomerId(customerId) {
  if (!customerId) return undefined;
  return queryOne('SELECT * FROM users WHERE paddle_customer_id = ?', [customerId]);
}

async function updateUserPlan(userId, plan, paddle = {}) {
  const sets = ['plan = ?'];
  const args = [plan];
  if (paddle.customerId !== undefined) {
    sets.push('paddle_customer_id = ?');
    args.push(paddle.customerId);
  }
  if (paddle.subscriptionId !== undefined) {
    sets.push('paddle_subscription_id = ?');
    args.push(paddle.subscriptionId);
  }
  if (paddle.subscriptionStatus !== undefined) {
    sets.push('paddle_subscription_status = ?');
    args.push(paddle.subscriptionStatus);
  }
  args.push(userId);
  await execute(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`, args);
}

async function updateFirmName(userId, firmName) {
  await execute('UPDATE users SET firm_name = ? WHERE id = ?', [firmName, userId]);
}

async function updateAccentColor(userId, accentColor) {
  await execute('UPDATE users SET accent_color = ? WHERE id = ?', [accentColor, userId]);
}

// Branding logo, stored through the storage layer like uploads: the
// record carries the same disk/blob field pair.
async function updateUserLogo(userId, { relPath, blobUrl, blobPathname, contentType }) {
  await execute(
    `UPDATE users SET logo_rel_path = ?, logo_blob_url = ?, logo_blob_pathname = ?,
       logo_content_type = ? WHERE id = ?`,
    [relPath, blobUrl, blobPathname, contentType, userId]
  );
}

// --- integrations (connected export accounts, e.g. Google Drive) ---
async function getIntegration(userId, provider) {
  return queryOne('SELECT * FROM user_integrations WHERE user_id = ? AND provider = ?', [
    userId,
    provider,
  ]);
}

async function upsertIntegration(userId, provider, { refreshToken, accountEmail }) {
  const existing = await getIntegration(userId, provider);
  if (existing) {
    await execute(
      `UPDATE user_integrations SET refresh_token = ?, account_email = ?, updated_at = ?
        WHERE user_id = ? AND provider = ?`,
      [refreshToken, accountEmail || null, now(), userId, provider]
    );
    return existing.id;
  }
  const info = await execute(
    `INSERT INTO user_integrations (user_id, provider, refresh_token, account_email, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [userId, provider, refreshToken, accountEmail || null, now(), now()]
  );
  return info.lastInsertRowid;
}

async function deleteIntegration(userId, provider) {
  await execute('DELETE FROM user_integrations WHERE user_id = ? AND provider = ?', [
    userId,
    provider,
  ]);
}

// --- sessions ---
async function insertSession(token, userId, createdAt) {
  await execute('INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)', [
    token,
    userId,
    createdAt,
  ]);
}

async function findSession(token) {
  return queryOne('SELECT * FROM sessions WHERE token = ?', [token]);
}

async function deleteSession(token) {
  await execute('DELETE FROM sessions WHERE token = ?', [token]);
}

// --- clients ---
async function insertClient(userId, name, email, whatsapp) {
  const info = await execute(
    'INSERT INTO clients (user_id, name, email, whatsapp, created_at) VALUES (?, ?, ?, ?, ?)',
    [userId, name, email || null, whatsapp || null, now()]
  );
  return info.lastInsertRowid;
}

async function listClientsByUser(userId) {
  return queryAll('SELECT * FROM clients WHERE user_id = ? ORDER BY name ASC', [userId]);
}

async function findClientById(id) {
  return queryOne('SELECT * FROM clients WHERE id = ?', [id]);
}

async function countClientsByUser(userId) {
  const row = await queryOne('SELECT COUNT(*) AS n FROM clients WHERE user_id = ?', [userId]);
  return row ? Number(row.n) : 0;
}

async function deleteClient(id, userId) {
  await execute('DELETE FROM clients WHERE id = ? AND user_id = ?', [id, userId]);
}

// --- templates ---
// items: [{ label, itemType: 'file' | 'question', answerKind: 'short' | 'long' | null }]
async function insertTemplate(userId, name, items) {
  const info = await execute(
    'INSERT INTO templates (user_id, name, is_builtin, created_at) VALUES (?, ?, 0, ?)',
    [userId, name, now()]
  );
  const templateId = info.lastInsertRowid;
  let pos = 0;
  for (const item of items) {
    await execute(
      'INSERT INTO template_items (template_id, label, item_type, answer_kind, position) VALUES (?, ?, ?, ?, ?)',
      [templateId, item.label, item.itemType || 'file', item.answerKind || null, pos++]
    );
  }
  return templateId;
}

// Built-ins plus the user's own templates.
async function listTemplatesForUser(userId) {
  return queryAll(
    `SELECT * FROM templates
      WHERE is_builtin = 1 OR user_id = ?
      ORDER BY is_builtin DESC, name ASC`,
    [userId]
  );
}

async function findTemplateById(id) {
  return queryOne('SELECT * FROM templates WHERE id = ?', [id]);
}

async function listTemplateItems(templateId) {
  return queryAll('SELECT * FROM template_items WHERE template_id = ? ORDER BY position ASC', [
    templateId,
  ]);
}

async function deleteTemplate(id, userId) {
  await execute('DELETE FROM template_items WHERE template_id = ?', [id]);
  await execute('DELETE FROM templates WHERE id = ? AND user_id = ? AND is_builtin = 0', [
    id,
    userId,
  ]);
}

// --- requests ---
async function insertRequest({
  userId,
  clientId,
  templateId,
  title,
  recurring,
  nextRunAt,
  dueDate = null,
  reminderDays = null,
  reminderPreset = null,
}) {
  const info = await execute(
    `INSERT INTO requests
       (user_id, client_id, template_id, title, token, status, recurring,
        next_run_at, due_date, reminder_days, reminder_preset, created_at)
     VALUES (?, ?, ?, ?, ?, 'open', ?, ?, ?, ?, ?, ?)`,
    [
      userId,
      clientId,
      templateId || null,
      title,
      newToken(),
      recurring ? 1 : 0,
      nextRunAt || null,
      dueDate || null,
      reminderDays ? JSON.stringify(reminderDays) : null,
      reminderPreset || null,
      now(),
    ]
  );
  return info.lastInsertRowid;
}

async function insertRequestItem(requestId, item, position) {
  const normalized =
    typeof item === 'string'
      ? { label: item, itemType: 'file', answerKind: null }
      : item;
  const info = await execute(
    `INSERT INTO request_items (request_id, label, item_type, answer_kind, position, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      requestId,
      normalized.label,
      normalized.itemType || 'file',
      normalized.answerKind || null,
      position,
      'pending',
      now(),
    ]
  );
  return info.lastInsertRowid;
}

async function updateRequestDueDate(requestId, dueDate) {
  await execute('UPDATE requests SET due_date = ? WHERE id = ?', [dueDate || null, requestId]);
}

async function findRequestById(id) {
  return queryOne('SELECT * FROM requests WHERE id = ?', [id]);
}

async function findRequestByToken(token) {
  return queryOne('SELECT * FROM requests WHERE token = ?', [token]);
}

async function listRequestsByUser(userId, statusFilter) {
  if (statusFilter === 'open' || statusFilter === 'complete') {
    return queryAll(
      'SELECT * FROM requests WHERE user_id = ? AND status = ? ORDER BY created_at DESC',
      [userId, statusFilter]
    );
  }
  return queryAll('SELECT * FROM requests WHERE user_id = ? ORDER BY created_at DESC', [userId]);
}

async function listItemsByRequest(requestId) {
  return queryAll('SELECT * FROM request_items WHERE request_id = ? ORDER BY position ASC', [
    requestId,
  ]);
}

async function findItemById(id) {
  return queryOne('SELECT * FROM request_items WHERE id = ?', [id]);
}

async function updateItemStatus(itemId, status, reviewNote) {
  await execute('UPDATE request_items SET status = ?, review_note = ? WHERE id = ?', [
    status,
    reviewNote,
    itemId,
  ]);
  // Sending a question item back clears the typed answer, so the item
  // is genuinely unanswered again and the client re-answers from
  // scratch (file items never carry an answer, so this is a no-op for
  // them).
  if (status === 'sent_back') {
    await execute('UPDATE request_items SET answer = NULL WHERE id = ?', [itemId]);
  }
}

// Record the client's typed answer to a question item.
async function answerItem(itemId, answer) {
  await execute(
    `UPDATE request_items SET answer = ?, status = 'answered', review_note = NULL
      WHERE id = ?`,
    [answer, itemId]
  );
}

// Is this checklist item satisfied? File items need a live upload
// ('uploaded' or 'accepted'); question items need a typed answer
// ('answered' or 'accepted'). One rule, used by status refresh, the
// dashboard, and the client page progress.
function itemSatisfied(item) {
  if (item.item_type === 'question') {
    return item.status === 'answered' || item.status === 'accepted';
  }
  return item.status === 'uploaded' || item.status === 'accepted';
}

// Recompute a request's status from its items: complete when every
// item is satisfied (uploads in place, questions answered); open
// otherwise. Returns the new status.
async function refreshRequestStatus(requestId) {
  const items = await listItemsByRequest(requestId);
  const complete = items.length > 0 && items.every(itemSatisfied);
  const request = await findRequestById(requestId);
  if (!request) return null;
  const newStatus = complete ? 'complete' : 'open';
  if (request.status !== newStatus) {
    await execute('UPDATE requests SET status = ?, completed_at = ? WHERE id = ?', [
      newStatus,
      complete ? now() : null,
      requestId,
    ]);
  }
  return newStatus;
}

// Recurrence carrier: the request row that will spawn the next month's
// request has recurring = 1 and a non-null next_run_at. When it spawns,
// the flag moves to the new request.
async function listDueRecurring() {
  return queryAll(
    'SELECT * FROM requests WHERE recurring = 1 AND next_run_at IS NOT NULL AND next_run_at <= ?',
    [now()]
  );
}

async function clearNextRun(requestId) {
  await execute('UPDATE requests SET next_run_at = NULL WHERE id = ?', [requestId]);
}

async function deleteRequest(id, userId) {
  await execute('DELETE FROM reminders WHERE request_id = ?', [id]);
  await execute('DELETE FROM uploads WHERE request_id = ?', [id]);
  await execute('DELETE FROM request_items WHERE request_id = ?', [id]);
  await execute('DELETE FROM requests WHERE id = ? AND user_id = ?', [id, userId]);
}

// --- uploads ---
// relPath is the file's path under DATA_DIR for disk-backed uploads.
// Blob-backed uploads (permanent cloud storage) carry blobUrl and
// blobPathname instead; relPath then holds the blob pathname so the
// record still has a meaningful storage path.
async function insertUpload({
  requestId,
  itemId,
  originalName,
  storedName,
  relPath,
  blobUrl = null,
  blobPathname = null,
  size,
  contentType,
}) {
  const info = await execute(
    `INSERT INTO uploads
       (request_id, item_id, original_name, stored_name, rel_path,
        blob_url, blob_pathname, size, content_type, uploaded_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      requestId,
      itemId,
      originalName,
      storedName,
      relPath,
      blobUrl,
      blobPathname,
      size,
      contentType || null,
      now(),
    ]
  );
  return info.lastInsertRowid;
}

async function listUploadsByRequest(requestId) {
  return queryAll('SELECT * FROM uploads WHERE request_id = ? ORDER BY uploaded_at ASC', [
    requestId,
  ]);
}

async function listUploadsByItem(itemId) {
  return queryAll('SELECT * FROM uploads WHERE item_id = ? ORDER BY uploaded_at ASC', [itemId]);
}

async function findUploadById(id) {
  return queryOne('SELECT * FROM uploads WHERE id = ?', [id]);
}

// Record the outcome of an automatic export attempt (Google Drive) on
// the upload row: status 'exported' or 'failed', detail carries the
// Drive file id or the failure reason.
async function updateUploadExport(uploadId, status, detail) {
  await execute('UPDATE uploads SET export_status = ?, export_detail = ? WHERE id = ?', [
    status,
    detail || null,
    uploadId,
  ]);
}

// --- reminders ---
async function insertReminder({ requestId, channel, step, dueAt }) {
  const info = await execute(
    `INSERT INTO reminders (request_id, channel, step, due_at, status, created_at)
     VALUES (?, ?, ?, ?, 'pending', ?)`,
    [requestId, channel, step, dueAt, now()]
  );
  return info.lastInsertRowid;
}

async function listRemindersByRequest(requestId) {
  return queryAll('SELECT * FROM reminders WHERE request_id = ? ORDER BY due_at ASC, channel ASC', [
    requestId,
  ]);
}

async function listDueReminders() {
  return queryAll(
    `SELECT * FROM reminders WHERE status = 'pending' AND due_at <= ? ORDER BY due_at ASC`,
    [now()]
  );
}

async function updateReminder(id, status, result) {
  await execute('UPDATE reminders SET status = ?, result = ?, processed_at = ? WHERE id = ?', [
    status,
    result,
    now(),
    id,
  ]);
}

// --- payments log ---
async function insertPaymentLog({
  userId = null,
  eventType,
  paddleCustomerId = null,
  paddleSubscriptionId = null,
  status = null,
  payloadJson = null,
  createdAt,
}) {
  await execute(
    `INSERT INTO payments_log
       (user_id, event_type, paddle_customer_id, paddle_subscription_id,
        status, payload_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [userId, eventType, paddleCustomerId, paddleSubscriptionId, status, payloadJson, createdAt]
  );
}

// ---------------------------------------------------------------------------
// Boot: create schema (if needed) and seed the built-in templates.
// ---------------------------------------------------------------------------
let initPromise = null;

function init() {
  if (!initPromise) {
    initPromise = (async () => {
      await ensureSchema();
      await seedBuiltins();
    })();
  }
  return initPromise;
}

module.exports = {
  DATA_DIR,
  now,
  newToken,
  backend: useNeon ? 'neon' : 'sqlite',
  init,
  queryAll,
  queryOne,
  // users
  insertUser,
  findUserByEmail,
  findUserById,
  findUserByPaddleCustomerId,
  updateUserPlan,
  updateFirmName,
  updateAccentColor,
  updateUserLogo,
  // integrations
  getIntegration,
  upsertIntegration,
  deleteIntegration,
  // sessions
  insertSession,
  findSession,
  deleteSession,
  // clients
  insertClient,
  listClientsByUser,
  findClientById,
  countClientsByUser,
  deleteClient,
  // templates
  insertTemplate,
  listTemplatesForUser,
  findTemplateById,
  listTemplateItems,
  deleteTemplate,
  // requests
  insertRequest,
  insertRequestItem,
  updateRequestDueDate,
  findRequestById,
  findRequestByToken,
  listRequestsByUser,
  listItemsByRequest,
  findItemById,
  updateItemStatus,
  answerItem,
  itemSatisfied,
  refreshRequestStatus,
  listDueRecurring,
  clearNextRun,
  deleteRequest,
  // uploads
  insertUpload,
  listUploadsByRequest,
  listUploadsByItem,
  findUploadById,
  updateUploadExport,
  // reminders
  insertReminder,
  listRemindersByRequest,
  listDueReminders,
  updateReminder,
  // payments
  insertPaymentLog,
};
