// DocChase central configuration.
//
// >>> THE PRODUCT NAME LIVES HERE AND ONLY HERE. <<<
// Rename the product by changing PRODUCT_NAME (and, if you like,
// PRODUCT_TAGLINE) in this one file; every page, email and reminder
// picks the name up from here.
const PRODUCT_NAME = 'DocChase';
const PRODUCT_TAGLINE = 'Stop chasing clients for documents.';

module.exports = {
  PRODUCT_NAME,
  PRODUCT_TAGLINE,

  // Pricing (display + plan logic). One paid plan, flat, no request limits.
  PRICE_MONTHLY_USD: 19,
  PRICE_YEARLY_USD: 190,
  FREE_CLIENT_LIMIT: 3, // free tier: at most this many clients

  // Reminder schedule, in days after a request is created. Day 0 is the
  // request itself; reminders stop automatically once a request completes.
  REMINDER_DAYS: [0, 3, 5, 7],

  // How often the in-app worker wakes up to process due reminders and
  // monthly recurrences. Override with REMINDER_INTERVAL_MS.
  REMINDER_INTERVAL_MS: (() => {
    const n = parseInt(process.env.REMINDER_INTERVAL_MS, 10);
    return Number.isFinite(n) && n >= 1000 ? n : 60 * 1000;
  })(),

  // Sender identity for outgoing email (Resend "from"). Falls back to the
  // Resend shared test sender until a domain is verified.
  MAIL_FROM: process.env.MAIL_FROM || `${PRODUCT_NAME} <onboarding@resend.dev>`,
};
