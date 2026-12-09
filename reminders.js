// Reminder engine + monthly recurrence.
//
// When a request is created, one reminder row per channel per step is
// scheduled from the rhythm the bookkeeper picked (presets and custom
// day lists in config.REMINDER_PRESETS; day 0 is the request itself).
// Due rows are processed by whichever trigger exists on the host:
//
//   - day 0 rows are dispatched immediately, inside the create-request
//     cycle (dispatchInitialReminders), so the first message goes out
//     even on hosts with no long-running process;
//   - the local worker (started by server.js, ticking every
//     config.REMINDER_INTERVAL_MS) processes due rows via tick();
//   - on serverless hosts (Vercel) the /api/cron-reminders endpoint runs
//     the same shared processing when a scheduler calls it.
//
// Processing one row works the same everywhere:
//
//   - request already complete  -> reminder marked "skipped"
//   - email channel             -> sent via mailer (Resend, or queued to
//                                  the outbox when no provider is set)
//   - whatsapp channel          -> sent/queued via the whatsapp module
//
// Because the completeness check happens at send time, reminders stop
// automatically the moment a request completes, and any still-pending
// steps resume on their own if an item is later sent back.
//
// The same worker spawns monthly recurring requests: a request with
// recurring = 1 and next_run_at in the past clones itself (same client,
// same items and reminder rhythm, due date moved to the same
// day-of-month next month) for the new month and hands the recurrence
// to the clone, so exactly one carrier exists at any time.
const db = require('./db');
const config = require('./config');
const { sendEmail, wrapBrandedHtml } = require('./mailer');
const { deliverWhatsApp } = require('./whatsapp');

function baseUrl() {
  return (
    process.env.PUBLIC_BASE_URL ||
    `http://localhost:${process.env.PORT || 3000}`
  ).replace(/\/+$/, '');
}

function uploadLink(request) {
  return `${baseUrl()}/u/${request.token}`;
}

function addDaysIso(iso, days) {
  const d = new Date(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString();
}

// First day of next month, 09:00 UTC, as an ISO string. Used as the
// next_run_at for a recurring request created "now".
function firstOfNextMonthIso(fromIso) {
  const d = new Date(fromIso);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1, 9, 0, 0)).toISOString();
}

function addOneMonthIso(iso) {
  const d = new Date(iso);
  return new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds())
  ).toISOString();
}

function monthLabel(iso) {
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

// 'YYYY-MM-DD' -> 'January 31, 2027' for client-facing text.
function formatDueDate(dueDate) {
  if (!dueDate) return '';
  const d = new Date(`${dueDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

// The same day-of-month one month later, clamped to the target month's
// last day (Jan 31 -> Feb 28). Input and output are 'YYYY-MM-DD'.
function nextMonthDueDate(dueDate) {
  if (!dueDate) return null;
  const [y, m, d] = dueDate.split('-').map(Number);
  if (!y || !m || !d) return null;
  const targetMonth = m === 12 ? 1 : m + 1;
  const targetYear = m === 12 ? y + 1 : y;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
  const day = Math.min(d, lastDay);
  const pad = (n) => String(n).padStart(2, '0');
  return `${targetYear}-${pad(targetMonth)}-${pad(day)}`;
}

// Validate a 'YYYY-MM-DD' date string; returns it unchanged or null.
function cleanDueDate(value) {
  const s = String(value || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : s;
}

// Turn the bookkeeper's rhythm choice into a concrete day list.
// Presets come from config; "custom" parses free text like "0,5,10":
// every token must be a whole number of days from 0 to 60, day 0 is
// added when missing, and the result is sorted and de-duplicated.
// Throws an Error with a bookkeeper-readable message on bad input.
function parseSchedule(preset, customRaw) {
  const key = Object.prototype.hasOwnProperty.call(config.REMINDER_PRESETS, preset)
    ? preset
    : 'default';
  if (key !== 'custom') {
    return { preset: key, days: [...config.REMINDER_PRESETS[key].days] };
  }
  const tokens = String(customRaw || '')
    .split(',')
    .map((t) => t.trim())
    .filter((t) => t !== '');
  if (!tokens.length) {
    throw new Error('For a custom rhythm, type the reminder days, e.g. 0,5,10.');
  }
  const days = [];
  for (const token of tokens) {
    if (!/^\d+$/.test(token)) {
      throw new Error(`"${token}" is not a valid reminder day. Use whole numbers of days, e.g. 0,5,10.`);
    }
    const n = Number(token);
    if (n > 60) {
      throw new Error('Reminder days must be between 0 and 60.');
    }
    days.push(n);
  }
  if (!days.includes(0)) days.push(0);
  return { preset: 'custom', days: [...new Set(days)].sort((a, b) => a - b) };
}

// The day list stored on a request row (JSON), falling back to the
// standard ladder for rows created before schedules were customisable.
function storedDays(request) {
  try {
    const parsed = JSON.parse(request.reminder_days || '');
    if (Array.isArray(parsed) && parsed.length) return parsed;
  } catch {
    // fall through to the default
  }
  return [...config.REMINDER_DAYS];
}

// Schedule the reminder ladder for a request from the rhythm stored
// on the request (see parseSchedule). Only channels the client
// actually has contact details for get rows. The "tax" rhythm adds one
// extra reminder on the day before the due date when a due date is set.
async function scheduleReminders(request, client) {
  const channels = [];
  if (client.email) channels.push('email');
  if (client.whatsapp) channels.push('whatsapp');
  const steps = storedDays(request).map((day) => ({
    step: day,
    dueAt: day === 0 ? request.created_at : addDaysIso(request.created_at, day),
  }));
  if (request.reminder_preset === 'tax' && request.due_date) {
    const dayBefore = new Date(`${request.due_date}T00:00:00Z`);
    dayBefore.setUTCDate(dayBefore.getUTCDate() - 1);
    // Keep the created-at time of day so the message lands at the same
    // hour as the rest of the ladder.
    const created = new Date(request.created_at);
    dayBefore.setUTCHours(
      created.getUTCHours(),
      created.getUTCMinutes(),
      created.getUTCSeconds(),
      created.getUTCMilliseconds()
    );
    const step = Math.round((dayBefore.getTime() - created.getTime()) / 86400000);
    if (step > 0 && !steps.some((s) => s.step === step)) {
      steps.push({ step, dueAt: dayBefore.toISOString() });
    }
  }
  steps.sort((a, b) => a.step - b.step);
  for (const { step, dueAt } of steps) {
    for (const channel of channels) {
      await db.insertReminder({ requestId: request.id, channel, step, dueAt });
    }
  }
}

// Create a request with its items copied from a template, its reminder
// ladder scheduled from the chosen rhythm, and (when recurring) its
// next_run_at set. `items` are { label, itemType, answerKind, docText }
// objects (plain strings are treated as file items). Shared by the web
// route and the recurrence spawner. Returns the request row.
async function createRequest({
  userId,
  client,
  templateId,
  items,
  title,
  recurring,
  dueDate = null,
  reminderDays = null,
  reminderPreset = null,
}) {
  const createdAt = db.now();
  const requestId = await db.insertRequest({
    userId,
    clientId: client.id,
    templateId,
    title,
    recurring: Boolean(recurring),
    nextRunAt: recurring ? firstOfNextMonthIso(createdAt) : null,
    dueDate: dueDate || null,
    reminderDays: reminderDays || [...config.REMINDER_DAYS],
    reminderPreset: reminderPreset || 'default',
  });
  let pos = 0;
  for (const item of items) {
    await db.insertRequestItem(requestId, item, pos++);
  }
  const request = await db.findRequestById(requestId);
  await scheduleReminders(request, client);
  return request;
}

function missingItems(items) {
  return items.filter((i) => i.status === 'pending' || i.status === 'sent_back');
}

function buildMessage({ request, client, user, items, step }) {
  const firm = (user && user.firm_name) || config.PRODUCT_NAME;
  const missing = missingItems(items);
  const list = missing.map((i) => `- ${i.label}`).join('\n');
  const link = uploadLink(request);
  const dueLine = request.due_date ? [`Due by ${formatDueDate(request.due_date)}.`] : [];
  let message;
  if (step === 0) {
    message = {
      subject: `${firm}: documents needed for "${request.title}"`,
      body: [
        `Hi ${client.name},`,
        '',
        `${firm} needs a few documents from you for "${request.title}".`,
        ...dueLine,
        'You can upload them from your phone with this one link, no account or login needed:',
        '',
        link,
        '',
        'Still needed:',
        list,
        '',
        'Thank you!',
      ].join('\n'),
    };
  } else {
    message = {
      subject: `Reminder: documents still needed for "${request.title}"`,
      body: [
        `Hi ${client.name},`,
        '',
        `A quick reminder from ${firm}: these documents for "${request.title}" are still outstanding:`,
        '',
        list,
        ...(dueLine.length ? ['', ...dueLine] : []),
        '',
        'Upload them here (no login needed):',
        link,
        '',
        'If you have already sent everything, you can ignore this message.',
      ].join('\n'),
    };
  }
  // Branded HTML half (the firm's logo and accent colour) alongside
  // the unchanged plain text.
  message.html = wrapBrandedHtml({
    firmName: firm,
    accentColor: user && user.accent_color,
    logoUrl: user ? logoUrlFor(user) : null,
    text: message.body,
  });
  return message;
}

// Absolute URL of the firm's branding logo, for emails and pages.
function logoUrlFor(user) {
  if (!user) return null;
  if (user.logo_blob_url) return user.logo_blob_url;
  if (user.logo_rel_path) return `${baseUrl()}/brand/logo/${user.id}`;
  return null;
}

// Process one due reminder row end to end and record the outcome on the
// row itself. Returns the outcome: 'sent' (a provider accepted it),
// 'queued' (no provider configured, parked in the outbox), 'skipped'
// (nothing to send: the request is complete or gone), or 'failed'.
// Completeness is re-checked here, at send time, so a request that
// completes never gets another reminder, and a sent-back item makes the
// still-pending steps relevant again on their own. Never throws.
async function processReminder(reminder) {
  try {
    const request = await db.findRequestById(reminder.request_id);
    if (!request) {
      await db.updateReminder(reminder.id, 'skipped', 'request no longer exists');
      return 'skipped';
    }
    const status = await db.refreshRequestStatus(request.id);
    if (status === 'complete') {
      await db.updateReminder(reminder.id, 'skipped', 'request complete');
      return 'skipped';
    }
    const client = await db.findClientById(request.client_id);
    const user = await db.findUserById(request.user_id);
    const items = await db.listItemsByRequest(request.id);
    const msg = buildMessage({ request, client, user, items, step: reminder.step });
    let result;
    if (reminder.channel === 'email') {
      result = await sendEmail({
        to: client.email,
        subject: msg.subject,
        body: msg.body,
        html: msg.html,
      });
    } else {
      result = await deliverWhatsApp({ to: client.whatsapp, body: `${msg.subject}\n\n${msg.body}` });
    }
    if (typeof result === 'string' && result.startsWith('failed')) {
      await db.updateReminder(reminder.id, 'failed', result);
      return 'failed';
    }
    await db.updateReminder(reminder.id, 'sent', result);
    return typeof result === 'string' && result.startsWith('queued') ? 'queued' : 'sent';
  } catch (err) {
    try {
      await db.updateReminder(reminder.id, 'failed', `failed: ${err.message}`);
    } catch {
      // The row update failed too; the outcome is still 'failed'.
    }
    return 'failed';
  }
}

function emptySummary() {
  return { processed: 0, sent: 0, queued: 0, skipped: 0, failed: 0 };
}

function tally(summary, outcome) {
  summary.processed++;
  if (outcome === 'sent') summary.sent++;
  else if (outcome === 'queued') summary.queued++;
  else if (outcome === 'skipped') summary.skipped++;
  else summary.failed++;
}

// Immediately process a request's day-0 (step 0) reminders. Called from
// the create-request route so the first email and WhatsApp messages go
// out in the same cycle that created the request, instead of waiting
// for a worker tick that may never come on a serverless host. Never
// throws: dispatch problems are recorded on the reminder rows and in
// the returned summary, not surfaced to the bookkeeper.
async function dispatchInitialReminders(requestId) {
  const summary = emptySummary();
  try {
    const rows = await db.listRemindersByRequest(requestId);
    for (const reminder of rows) {
      if (Number(reminder.step) !== 0 || reminder.status !== 'pending') continue;
      tally(summary, await processReminder(reminder));
    }
  } catch (err) {
    console.error('initial reminder dispatch failed:', err.message);
  }
  return summary;
}

// Process every due reminder once. Returns a summary of what happened.
async function processDueReminders() {
  const due = await db.listDueReminders();
  const summary = emptySummary();
  for (const reminder of due) {
    tally(summary, await processReminder(reminder));
  }
  return summary;
}

// Spawn the next month's request for every due recurring carrier.
async function processRecurring() {
  const carriers = await db.listDueRecurring();
  let spawned = 0;
  for (const carrier of carriers) {
    const client = await db.findClientById(carrier.client_id);
    if (!client) {
      await db.clearNextRun(carrier.id);
      continue;
    }
    const items = await db.listItemsByRequest(carrier.id);
    const baseTitle = carrier.title.replace(/ — [A-Z][a-z]+ \d{4}$/, '');
    await createRequest({
      userId: carrier.user_id,
      client,
      templateId: carrier.template_id,
      // Same checklist (labels and item types), fresh statuses and no
      // answers carried over; the same reminder rhythm; the due date
      // moves to the same day-of-month next month when one was set.
      items: items.map((i) => ({
        label: i.label,
        itemType: i.item_type || 'file',
        answerKind: i.answer_kind || null,
        docText: i.document_text || null,
      })),
      title: `${baseTitle} — ${monthLabel(db.now())}`,
      recurring: true,
      dueDate: nextMonthDueDate(carrier.due_date),
      reminderDays: storedDays(carrier),
      reminderPreset: carrier.reminder_preset || 'default',
    });
    // The clone computed its own next_run_at from "now"; make sure the
    // cadence stays monthly from the carrier's slot even if the worker
    // ran late, then retire the old carrier.
    await db.clearNextRun(carrier.id);
    spawned++;
  }
  return { carriers: carriers.length, spawned };
}

let timer = null;
let ticking = false;

async function tick() {
  if (ticking) return;
  ticking = true;
  try {
    await db.init();
    await processDueReminders();
    await processRecurring();
  } catch (err) {
    console.error('reminder worker tick failed:', err.message);
  } finally {
    ticking = false;
  }
}

function startWorker() {
  if (timer) return;
  tick();
  timer = setInterval(tick, config.REMINDER_INTERVAL_MS);
  if (typeof timer.unref === 'function') timer.unref();
}

module.exports = {
  createRequest,
  scheduleReminders,
  processReminder,
  dispatchInitialReminders,
  processDueReminders,
  processRecurring,
  startWorker,
  baseUrl,
  uploadLink,
  logoUrlFor,
  parseSchedule,
  storedDays,
  cleanDueDate,
  formatDueDate,
  nextMonthDueDate,
  firstOfNextMonthIso,
  addOneMonthIso,
  monthLabel,
};
