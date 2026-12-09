# DocChase

**Stop chasing clients for documents.**

DocChase is a standalone SaaS for bookkeepers and small accounting firms.
Every month they chase clients for receipts, invoices and bank statements;
clients ignore emails and refuse to log into portals. DocChase gives each
client **one no-login link**: the client opens it on their phone, sees a
short checklist, uploads photos or PDFs, and the system sends **automatic
reminders (email + WhatsApp)** until everything is in. The bookkeeper gets
one dashboard showing who is complete, who is pending, and exactly which
items are missing.

Positioning: **$19/month flat, no request limits, WhatsApp-first
reminders.** (Content Snare charges $35 to $119/mo with active-request
limits and no WhatsApp; TaxDome starts at $1,500/yr.) A free tier covers
up to 3 clients.

> The product name lives in exactly one place: `PRODUCT_NAME` in
> `config.js`. Rename it there and every page, email and reminder follows.

## Run it locally

```bash
node server.js            # http://localhost:3000
PORT=3100 node server.js  # custom port
```

Node 22+ required. **Zero npm dependencies** (Node standard library
only), so there is nothing to install. With no environment variables set,
the app uses a local SQLite file and queues all outgoing email/WhatsApp
to `data/outbox.jsonl`, so the full flow is testable end to end offline.

## How it works

1. The bookkeeper signs up, adds clients (name, email, WhatsApp number),
   and optionally sets their firm name under Settings. The firm name is
   what clients see on upload pages and in reminders.
2. They create a **document request** from a checklist template: two
   built-ins (Monthly Bookkeeping Pack, Tax Season Pack) plus their own
   custom templates. A request can repeat monthly on its own.
3. The client gets one link (`/u/<token>`), no login. They upload per
   checklist item; progress ticks off as files arrive.
4. Reminders are scheduled at day 0, 3, 5 and 7 by email and WhatsApp.
   An in-app worker (every 60s by default) sends what is due and **stops
   automatically when the request is complete**; if an item is sent back,
   still-pending steps resume on their own.
5. The bookkeeper reviews each upload: **Accept**, or **Send back** with
   a note the client sees on their page. Files are stored per client per
   request and can be downloaded individually or as one ZIP.

## Files

| File | What it does |
|---|---|
| `config.js` | Product name, pricing, reminder schedule (single source) |
| `server.js` | HTTP server + starts the reminder worker |
| `app.js` | All routes (public pages, auth, bookkeeper area, upload page, webhook) |
| `views.js` | Server-rendered HTML (landing, pricing, dashboard, upload page, ...) |
| `db.js` | Data layer: Neon Postgres via `DATABASE_URL`, else local SQLite |
| `auth.js` | scrypt password hashing + server-side sessions |
| `reminders.js` | Reminder ladder, send worker, monthly recurrence |
| `mailer.js` | Email via Resend; queues to `data/outbox.jsonl` when unconfigured |
| `whatsapp.js` | WhatsApp via Meta Cloud API / Twilio; queues when unconfigured |
| `paddle.js` | Paddle checkout config, webhook verification, plan updates |
| `multipart.js` | Minimal multipart/form-data parser (binary safe) |
| `zip.js` | Minimal ZIP writer (store method) for whole-request downloads |

## Configuration

See `.env.example` for the full list. Highlights:

- `DATABASE_URL` — set in production (Neon Postgres). Unset = SQLite.
- `PUBLIC_BASE_URL` — used for upload links inside emails/reminders.
- `RESEND_API_KEY`, `MAIL_FROM` — real email. Unset = outbox queue.
- `WHATSAPP_CLOUD_TOKEN` + `WHATSAPP_PHONE_NUMBER_ID`, or Twilio vars —
  real WhatsApp. Unset = outbox queue.
- `PADDLE_*` — this product's own Paddle prices/token/secret. Unset =
  billing page shows "checkout is being set up" and the webhook answers
  503. Nothing is faked.
- `REMINDER_INTERVAL_MS` — worker tick (default 60000).
- `DOCCHASE_DATA_DIR` — where the SQLite db, uploads and outbox live.

## Data layout

```
data/
  docchase.db        SQLite database (local mode only)
  outbox.jsonl       queued email/WhatsApp when no provider is configured
  uploads/<userId>/<clientId>/<requestId>/<itemId>-<ts>-<clean name>
```

## Before a public launch

1. Buy a domain and point it at a host; set `PUBLIC_BASE_URL`.
2. Create a Vercel project (or any Node host) for this codebase and a
   Neon database; set `DATABASE_URL`. Note uploads use the local disk,
   so on ephemeral hosts move uploads to object storage before real use.
3. Create this product in Paddle (product + $19/mo and $190/yr prices +
   webhook destination pointing at `/webhooks/paddle`) and set the
   `PADDLE_*` env vars.
4. Verify a sending domain in Resend and set `RESEND_API_KEY`/`MAIL_FROM`.
5. Connect WhatsApp (Meta Cloud API or Twilio) and set its env vars.
6. Rename the product in `config.js` if "DocChase" is not the final name.
