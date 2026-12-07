# Production runbook

This is what to set up, what the app already does for you, and what is **not** covered yet. Read the last section before
announcing the service publicly.

## 1. Deploy checklist

| Step | Detail |
| --- | --- |
| Two deployments | One project with `NEXT_PUBLIC_APP_MODE=report` (public) and one with `console` (staff). Same repo, same database, same env vars otherwise. |
| Database | PostgreSQL 13+ (Neon, Supabase, RDS, Cloud SQL...). Set `DATABASE_URL` to the **pooled** (PgBouncer / pooler) URL and append `sslmode=verify-full`. |
| Secrets | `SESSION_SECRET` (>= 32 random chars), `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `CRON_SECRET`. See `.env.example`. |
| First start | The first request creates the schema (versioned migrations) and the bootstrap admin. A fresh database contains **no sample data**. |
| After first sign-in | Add yourself under *Users & access*, then disable the bootstrap admin. |
| Heartbeat | Schedule `GET /api/cron/escalate` with header `Authorization: Bearer $CRON_SECRET` every 1-5 min (Vercel Cron, or the included `.github/workflows/sweep.yml` with repo secrets `SITE_URL` and `CRON_SECRET`). Without it, escalation only advances while someone has a page open. |
| Email | `RESEND_API_KEY` + `MAIL_FROM` on a domain you have verified (SPF/DKIM). Without it, invitations, resets and volunteer emails are skipped. |
| Monitoring | Point an uptime monitor at `/api/health` (503 when the database is down or the schema is out of date). Set `ERROR_WEBHOOK_URL` to get unhandled server errors in Slack/Discord. Logs are one JSON object per line. |

## 2. Database

* **Engine:** PostgreSQL, accessed with `pg`. Writes are transactional; staff actions lock the affected case rows
  (`SELECT ... FOR UPDATE`) so two people acting on one case are serialised (proved by the integration tests).
* **Migrations:** versioned and forward-only in `lib/migrations.ts`, applied once under an advisory lock. Add a new entry with
  the next number; never edit a shipped one. For very large tables build indexes by hand with `CREATE INDEX CONCURRENTLY`.
* **Connections:** each server instance holds at most `DB_POOL_MAX` (default 5). `instances x DB_POOL_MAX` must stay below
  your database's limit, which is why the pooled URL is mandatory on serverless hosting.
* **Indexes:** open cases, geo lookups for volunteers/cases, per-responder and per-volunteer lookups, retention scans.
* **Backups (you must enable this, the app cannot):** turn on point-in-time recovery at your provider (Neon: history
  retention; RDS/Cloud SQL: automated backups + PITR). Also keep an independent copy:
  `pg_dump --format=custom "$DIRECT_DATABASE_URL" > jeevraksha-$(date +%F).dump`. **Do a restore drill into a scratch
  database before launch**; an untested backup is not a backup.
* **Retention (runs in the heartbeat):** reporter name/phone/messages blanked `RETENTION_DAYS` (30) after a case closes;
  notifications `NOTIFICATION_RETENTION_DAYS` (60); audit log `AUDIT_RETENTION_DAYS` (730); expired rate-limit rows,
  reset tokens and orphan photos removed.
* **Tests:** `npm test` includes integration tests that run against a real PostgreSQL when `TEST_DATABASE_URL` is set
  (CI does this with a Postgres service). They use a throw-away schema and clean up after themselves.

## 3. How it behaves under load (and the limits)

Built in:

* Volunteers can number in the thousands, so only those near a relevant case are loaded per transaction (geo index);
  responders (NGOs, vets, shelters) are always loaded because every dispatch needs them.
* The admin/NGO board always lists **every open case**, plus the 150 most recent closed ones; public counters are computed
  in SQL, so they stay exact at any volume.
* The public map is CDN-cached for 5 s: any number of visitors costs one database read per few seconds.
* The staff console polls every 4 s only while the tab is visible, and an unchanged snapshot is answered with a body-less
  `304`. The escalation sweep runs at most once per 10 s per instance and skips rows being edited.
* Volunteer emails are claimed under a row lock before sending: at most once per case, never duplicated across instances.

**Not measured:** no load test has been run. Before launch, run one against a staging copy (k6 or Artillery) that mimics
your expected peak: many `GET /api/public/overview`, report submissions, and polling staff sessions. Watch `/api/health`
(`pool.waiting` should stay near 0) and your database CPU. Polling is simple and robust to roughly a few hundred
simultaneous staff sessions; beyond that, replace it with server-sent events or a managed realtime service.

## 4. Security notes

* Passwords: scrypt. Sessions: signed, HTTP-only cookies with server-side revocation (disable user / password change).
* Rate limits (login, register, report, reset) are stored in PostgreSQL, so they hold across instances.
* `clientIp` trusts `X-Forwarded-For`. That is correct behind Vercel/Cloudflare; if you host elsewhere, make sure only your
  proxy can reach the app, or attackers can spoof their IP and dodge the per-IP limits.
* Strict CSP and security headers are set in `next.config.mjs`. Volunteers never see reporter identity.

## 5. Known gaps (be honest with yourself before launch)

1. **Alerts only reach people who are looking or read email.** Volunteers get in-app alerts (while the page is open) and
   email. There is no mobile push or SMS/WhatsApp, which is the biggest remaining functional gap for emergencies. Add Web Push
   (service worker + VAPID keys) and/or an SMS provider (Twilio, MSG91) next.
2. **Photos live in PostgreSQL** (JPEG, <= ~300 KB, as base64). Fine for thousands of cases; move them to object storage
   (S3, R2, Vercel Blob) once the photos table passes a few GB.
3. **Bot protection** on the public report form is only per-IP rate limiting. Put Cloudflare Turnstile/hCaptcha or your
   provider's WAF in front before going viral.
4. **No outbound email queue.** A failed send is logged and skipped, not retried. Use a provider with webhooks, or add an
   outbox table if email becomes critical.
5. **Admin accounts have no two-factor authentication.**
6. **No load test, no restore drill, no penetration test, no legal review** (privacy policy, terms and DPDP/GDPR duties for
   reporters' data, volunteer liability) have been done by the author. These need a human and your real environment.
7. **Languages:** English and Hindi only.
