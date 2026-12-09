// WhatsApp delivery, same queued pattern as FormLever.
//
// WhatsApp sending is not connected yet, so by default every message is
// appended to data/outbox.jsonl with channel "whatsapp" and the caller is
// told it was queued. When a provider is configured via env vars the same
// function sends for real:
//   Meta WhatsApp Business Cloud API:
//     WHATSAPP_CLOUD_TOKEN       permanent access token from Meta
//     WHATSAPP_PHONE_NUMBER_ID   sender phone number ID (not the number)
//   Twilio:
//     TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_WHATSAPP_FROM
const { appendOutbox } = require('./mailer');

function metaConfigured() {
  return Boolean(process.env.WHATSAPP_CLOUD_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
}

function twilioConfigured() {
  return Boolean(
    process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_WHATSAPP_FROM
  );
}

async function deliverWhatsApp({ to, body }) {
  if (metaConfigured()) {
    try {
      const res = await fetch(
        `https://graph.facebook.com/v21.0/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${process.env.WHATSAPP_CLOUD_TOKEN}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: String(to).replace(/[^\d]/g, ''),
            type: 'text',
            text: { body },
          }),
        }
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        return `failed: WhatsApp Cloud API ${res.status} ${data?.error?.message || ''}`.trim();
      }
      return 'sent via WhatsApp Cloud API';
    } catch (err) {
      return `failed: ${err.message}`;
    }
  }

  if (twilioConfigured()) {
    try {
      const sid = process.env.TWILIO_ACCOUNT_SID;
      const params = new URLSearchParams({
        From: `whatsapp:${process.env.TWILIO_WHATSAPP_FROM}`,
        To: `whatsapp:${to}`,
        Body: body,
      });
      const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
        method: 'POST',
        headers: {
          Authorization:
            'Basic ' + Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64'),
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params,
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        return `failed: Twilio ${res.status} ${data?.message || ''}`.trim();
      }
      return 'sent via Twilio WhatsApp';
    } catch (err) {
      return `failed: ${err.message}`;
    }
  }

  appendOutbox({ channel: 'whatsapp', to, body });
  return 'queued (no WhatsApp provider configured)';
}

module.exports = { deliverWhatsApp };
