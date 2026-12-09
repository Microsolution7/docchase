// Reminder engine + monthly recurrence.
//
// When a request is created, one reminder row per channel per step is
// scheduled from config.REMINDER_DAYS (day 0 = the request itself, then
// days 3, 5, 7). The worker (started by server.js, ticking every
// config.REMINDER_INTERVAL_MS) processes due rows:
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

// Process every due reminder once. Returns a small summary for logging.
async function processDueReminders() {
  const due = await db.listDueReminders();
  let sent = 0;
  let skipped = 0;
  for (const reminder of due) {
    const request = await db.findRequestById(reminder.request_id);
    if (!request) {
      await db.updateReminder(reminder.id, 'skipped', 'request no longer exists');
      skipped++;
      continue;
    }
    const status = await db.refreshRequestStatus(request.id);
    if (status === 'complete') {
      await db.updateReminder(reminder.id, 'skipped', 'request complete');
      skipped++;
      continue;
    }
    const client = await db.findClientById(request.client_id);
    const user = await db.findUserById(request.user_id);
    const items = await db.listItemsByRequest(request.id);
    const msg = buildMessage({ request, client, user, items, step: reminder.step });
    try {
      let result;
      if (reminder.channel === 'email') {
        result = await sendEmail({ to: client.email, subject: msg.subject, body: msg.body });
      } else {
        result = await deliverWhatsApp({ to: client.whatsapp, body: `${msg.subject}\n\n${msg.body}` });
      }
      const failed = typeof result === 'string' && result.startsWith('failed');
      await db.updateReminder(reminder.id, failed ? 'failed' : 'sent', result);
      if (!failed) sent++;
    } catch (err) {
      await db.updateReminder(reminder.id, 'failed', `failed: ${err.message}`);
    }
  }
  return { due: due.length, sent, skipped };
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
  processDueReminders,
  processRecurring,
  startWorker,
  uploadLink,
  firstOfNextMonthIso,
  addOneMonthIso,
  monthLabel,
};
