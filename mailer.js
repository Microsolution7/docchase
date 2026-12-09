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
  const payload = {
    from: MAIL_FROM,
    to: email.to,
    subject: email.subject,
    text: email.body,
  };
  if (email.html) payload.html = email.html;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`Resend API error: ${res.status}`);
  return 'sent via Resend';
}

// Send one email. `body` is the plain-text version (always sent);
// `html` is an optional branded HTML alternative sent alongside it.
// Returns a status string describing what actually happened; throws
// only on provider errors the caller may want to record as a failed
// delivery.
async function sendEmail({ to, subject, body, html }) {
  const email = { channel: 'email', to, subject, body };
  if (html) email.html = html;
  if (process.env.RESEND_API_KEY) return sendViaResend(email);
  appendOutbox(email);
  return 'queued (no mail provider configured)';
}

function escHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Wrap a plain-text email body in a simple branded HTML shell: the
// firm's accent colour as the header band, their logo when they have
// one, the firm name, and the text with line breaks preserved. Used for
// the HTML half of reminder and notification emails; the text half is
// unchanged. Returns '' when there is nothing to brand with beyond the
// defaults, so callers can pass the result straight through.
function wrapBrandedHtml({ firmName, accentColor, logoUrl, text }) {
  const accent = /^#[0-9a-fA-F]{6}$/.test(accentColor || '')
    ? accentColor
    : '#2f5cff';
  const logo = logoUrl
    ? `<img src="${escHtml(logoUrl)}" alt="" style="max-height:44px;max-width:180px;display:block;margin-bottom:8px">`
    : '';
  const paragraphs = String(text || '')
    .split(/\n{2,}/)
    .map(
      (block) =>
        `<p style="margin:0 0 14px">${block
          .split('\n')
          .map(escHtml)
          .join('<br>')}</p>`
    )
    .join('');
  return [
    '<div style="font-family:Arial,Helvetica,sans-serif;color:#1c2333;max-width:600px;margin:0 auto">',
    `<div style="background:${accent};padding:16px 20px;border-radius:8px 8px 0 0">`,
    logo,
    `<span style="color:#ffffff;font-size:18px;font-weight:bold">${escHtml(firmName || '')}</span>`,
    '</div>',
    `<div style="border:1px solid #e2e6f0;border-top:0;padding:20px;border-radius:0 0 8px 8px">${paragraphs}</div>`,
    '</div>',
  ].join('');
}

module.exports = { sendEmail, appendOutbox, OUTBOX_PATH, wrapBrandedHtml };
