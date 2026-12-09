// Email delivery + the shared outbox.
//
// Behaviour when no mail provider is configured: the email is appended as
// one JSON line to data/outbox.jsonl and the caller is told it was
// "queued (no mail provider configured)". WhatsApp queues into the same
// outbox file with channel "whatsapp". Nothing is ever faked as sent, and
// the whole product is testable locally end to end in this dev mode.
//
// To send real email, set RESEND_API_KEY (and optionally MAIL_FROM).
const fs = require('node:fs');
const path = require('node:path');
const { DATA_DIR, now } = require('./db');
const { MAIL_FROM } = require('./config');

const OUTBOX_PATH = path.join(DATA_DIR, 'outbox.jsonl');

function appendOutbox(entry) {
  fs.appendFileSync(OUTBOX_PATH, JSON.stringify({ queued_at: now(), ...entry }) + '\n');
}

async function sendViaResend(email) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: MAIL_FROM,
      to: email.to,
      subject: email.subject,
      text: email.body,
    }),
  });
  if (!res.ok) throw new Error(`Resend API error: ${res.status}`);
  return 'sent via Resend';
}

// Send one plain-text email. Returns a status string describing what
// actually happened; throws only on provider errors the caller may want
// to record as a failed delivery.
async function sendEmail({ to, subject, body }) {
  const email = { channel: 'email', to, subject, body };
  if (process.env.RESEND_API_KEY) return sendViaResend(email);
  appendOutbox(email);
  return 'queued (no mail provider configured)';
}

module.exports = { sendEmail, appendOutbox, OUTBOX_PATH };
