// Reminder engine + monthly recurrence.
//
// When a request is created, one reminder row per channel per step is
// scheduled from config.REMINDER_DAYS (day 0 = the request itself, then
// days 3, 5, 7). Due rows are processed by whichever trigger exists on
// the host:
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
// same item labels) for the new month and hands the recurrence to the
// clone, so exactly one carrier exists at any time.
const db = require('./db');
const config = require('./config');
const { sendEmail } = require('./mailer');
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

// Schedule the full reminder ladder for a request. Only channels the
// client actually has contact details for get rows.
async function scheduleReminders(request, client) {
  const channels = [];
  if (client.email) channels.push('email');
  if (client.whatsapp) channels.push('whatsapp');
  for (const step of config.REMINDER_DAYS) {
    const dueAt = step === 0 ? request.created_at : addDaysIso(request.created_at, step);
    for (const channel of channels) {
      await db.insertReminder({ requestId: request.id, channel, step, dueAt });
    }
  }
}

// Create a request with its items copied from a template, its reminder
// ladder scheduled, and (when recurring) its next_run_at set. Shared by
// the web route and the recurrence spawner. Returns the request row.
async function createRequest({ userId, client, templateId, itemLabels, title, recurring }) {
  const createdAt = db.now();
  const requestId = await db.insertRequest({
    userId,
    clientId: client.id,
    templateId,
    title,
    recurring: Boolean(recurring),
    nextRunAt: recurring ? firstOfNextMonthIso(createdAt) : null,
  });
  let pos = 0;
  for (const label of itemLabels) {
    await db.insertRequestItem(requestId, label, pos++);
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
  if (step === 0) {
    return {
      subject: `${firm}: documents needed for "${request.title}"`,
      body: [
        `Hi ${client.name},`,
        '',
        `${firm} needs a few documents from you for "${request.title}".`,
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
  }
  return {
    subject: `Reminder: documents still needed for "${request.title}"`,
    body: [
      `Hi ${client.name},`,
      '',
      `A quick reminder from ${firm}: these documents for "${request.title}" are still outstanding:`,
      '',
      list,
      '',
      'Upload them here (no login needed):',
      link,
      '',
      'If you have already sent everything, you can ignore this message.',
    ].join('\n'),
  };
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
      result = await sendEmail({ to: client.email, subject: msg.subject, body: msg.body });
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
      itemLabels: items.map((i) => i.label),
      title: `${baseTitle} — ${monthLabel(db.now())}`,
      recurring: true,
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
  firstOfNextMonthIso,
  addOneMonthIso,
  monthLabel,
};
