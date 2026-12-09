// Emails to the bookkeeper (the account owner) about client activity.
//
// Two events, both triggered only by uploads through the public
// no-login /u/<token> page (never by the bookkeeper's own actions in
// the dashboard):
//
//   - a client uploaded a file for one document item
//   - a request became complete (every item has a live upload); this
//     one fires only on the transition into "complete", so later
//     re-uploads never re-send it
//
// Delivery goes through the shared mailer: real email via Resend when
// configured, the local outbox otherwise. Every function here swallows
// its own errors and returns a short outcome string, because a
// notification problem must never fail the client's upload.
const config = require('./config');
const { sendEmail, wrapBrandedHtml } = require('./mailer');
const { baseUrl, logoUrlFor } = require('./reminders');

function requestPageLink(request) {
  return `${baseUrl()}/requests/${request.id}`;
}

function brandedHtml(user, firm, body) {
  return wrapBrandedHtml({
    firmName: firm,
    accentColor: user && user.accent_color,
    logoUrl: logoUrlFor(user),
    text: body,
  });
}

async function notifyUpload({ user, client, request, item, fileName }) {
  try {
    if (!user || !user.email) return 'skipped (bookkeeper has no email)';
    const firm = user.firm_name || config.PRODUCT_NAME;
    const body = [
      `Good news: ${client.name} just uploaded a document for "${request.title}".`,
      '',
      `Document: ${item.label}`,
      `File: ${fileName}`,
      '',
      'Review it here:',
      requestPageLink(request),
    ].join('\n');
    const result = await sendEmail({
      to: user.email,
      subject: `${firm}: ${client.name} uploaded "${item.label}"`,
      body,
      html: brandedHtml(user, firm, body),
    });
    return result;
  } catch (err) {
    console.error('upload notification failed:', err.message);
    return `failed: ${err.message}`;
  }
}

async function notifySignature({ user, client, request, item }) {
  try {
    if (!user || !user.email) return 'skipped (bookkeeper has no email)';
    const firm = user.firm_name || config.PRODUCT_NAME;
    const body = [
      `Good news: ${client.name} just signed "${item.label}" for "${request.title}".`,
      '',
      'The signed record, including the document text, signer name, date and signature image, is saved with the request.',
      '',
      'Review it here:',
      requestPageLink(request),
    ].join('\n');
    const result = await sendEmail({
      to: user.email,
      subject: `${firm}: ${client.name} signed "${item.label}"`,
      body,
      html: brandedHtml(user, firm, body),
    });
    return result;
  } catch (err) {
    console.error('signature notification failed:', err.message);
    return `failed: ${err.message}`;
  }
}

async function notifyRequestComplete({ user, client, request }) {
  try {
    if (!user || !user.email) return 'skipped (bookkeeper has no email)';
    const firm = user.firm_name || config.PRODUCT_NAME;
    const body = [
      `All documents received: ${client.name} has now uploaded everything requested for "${request.title}".`,
      '',
      'Nothing is outstanding for this request. Review or download the files here:',
      requestPageLink(request),
    ].join('\n');
    const result = await sendEmail({
      to: user.email,
      subject: `${firm}: all documents received for "${request.title}"`,
      body,
      html: brandedHtml(user, firm, body),
    });
    return result;
  } catch (err) {
    console.error('completion notification failed:', err.message);
    return `failed: ${err.message}`;
  }
}

module.exports = { notifyUpload, notifySignature, notifyRequestComplete, requestPageLink };
