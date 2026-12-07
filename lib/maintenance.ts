import { ensureSchema, pool } from "./db.ts";
import { features } from "./features.ts";
import { maybePurgePersonalData } from "./repo.ts";

const DAY = 86_400_000;
const days = (name: string, fallback: number) => Math.max(1, Number(process.env[name] ?? fallback) || fallback);

/** Delete up to `limit` rows per run, so one run never holds a long lock; repeated runs drain any backlog. */
async function trim(table: string, column: string, cutoff: number, limit = 5000): Promise<number> {
  const r = await pool().query(
    `DELETE FROM ${table} WHERE ctid IN (SELECT ctid FROM ${table} WHERE ${column} < $1 LIMIT ${limit})`,
    [cutoff],
  );
  return r.rowCount ?? 0;
}

/**
 * Housekeeping that keeps the database small and the privacy promises true. Safe to run often and concurrently.
 * Retention is configurable: NOTIFICATION_RETENTION_DAYS (default 60), AUDIT_RETENTION_DAYS (default 730),
 * RETENTION_DAYS (reporter personal data on closed cases, default 30).
 */
export async function runMaintenance(now = Date.now()): Promise<Record<string, number>> {
  await ensureSchema();
  const p = pool();
  const out: Record<string, number> = {};
  out.rateLimits = await trim("rate_limits", "reset_at", now - 60 * 60_000);
  out.resetTokens = await trim("password_resets", "expires_at", now - DAY);
  out.notifications = await trim("notifications", "at", now - days("NOTIFICATION_RETENTION_DAYS", 60) * DAY);
  out.audit = await trim("audit", "at", now - days("AUDIT_RETENTION_DAYS", 730) * DAY);
  out.sentEmails = await trim("email_outbox", "COALESCE(sent_at, created_at)", now - 7 * DAY);
  out.orphanPhotos = (await p.query("DELETE FROM photos p WHERE NOT EXISTS (SELECT 1 FROM cases c WHERE c.id = p.case_id)")).rowCount ?? 0;
  out.personalDataPurged = await maybePurgePersonalData(features().retentionDays);
  return out;
}
