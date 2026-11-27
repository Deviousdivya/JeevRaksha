import { Pool, type PoolClient } from "pg";
import { buildSeed } from "./seed.ts";
import { hashCode } from "./session.ts";
import type { AppState, Case } from "./types.ts";

const g = globalThis as unknown as { __jrPool?: Pool; __jrReady?: Promise<void> | null };

export function pool(): Pool {
  if (!g.__jrPool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not configured");
    g.__jrPool = new Pool({ connectionString: url, max: 4, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 10_000 });
  }
  return g.__jrPool;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS orgs (id text PRIMARY KEY, data jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS org_auth (org_id text PRIMARY KEY, code_hash text NOT NULL);
CREATE TABLE IF NOT EXISTS cases (
  id text PRIMARY KEY,
  animal_id text UNIQUE NOT NULL,
  status text NOT NULL,
  org_id text,
  vet_id text,
  priority text NOT NULL,
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL,
  data jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS cases_status_idx ON cases(status);
CREATE INDEX IF NOT EXISTS cases_created_idx ON cases(created_at DESC);
CREATE TABLE IF NOT EXISTS photos (case_id text PRIMARY KEY, data_url text NOT NULL);
CREATE TABLE IF NOT EXISTS notifications (
  id text PRIMARY KEY, at bigint NOT NULL, to_key text NOT NULL, case_id text, data jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS notifications_to_idx ON notifications(to_key, at DESC);
CREATE TABLE IF NOT EXISTS audit (id text PRIMARY KEY, at bigint NOT NULL, data jsonb NOT NULL);
CREATE INDEX IF NOT EXISTS audit_at_idx ON audit(at DESC);
CREATE TABLE IF NOT EXISTS rate_limits (key text PRIMARY KEY, count int NOT NULL, reset_at bigint NOT NULL);
`;

function seedCodes(): { staff: string; admin: string } {
  const staff = process.env.STAFF_CODE;
  const admin = process.env.ADMIN_CODE;
  if (staff && admin) return { staff, admin };
  if (process.env.NODE_ENV === "production") throw new Error("STAFF_CODE and ADMIN_CODE must be configured");
  return { staff: staff ?? "staff-demo", admin: admin ?? "admin-demo" };
}

/** Insert or update only the cases/notifications/audit/orgs that differ between `before` and `after`. */
export async function persist(client: PoolClient, before: AppState, after: AppState): Promise<void> {
  const prevCase = new Map(before.cases.map((c) => [c.id, c]));
  for (const c of after.cases) {
    if (prevCase.get(c.id) === c) continue;
    await upsertCase(client, c);
  }
  const prevOrg = new Map(before.orgs.map((o) => [o.id, o]));
  for (const o of after.orgs) {
    if (prevOrg.get(o.id) === o) continue;
    await client.query(
      "INSERT INTO orgs(id,data) VALUES($1,$2) ON CONFLICT (id) DO UPDATE SET data=EXCLUDED.data",
      [o.id, JSON.stringify(o)],
    );
  }
  const seenN = new Set(before.notifications.map((n) => n.id));
  for (const n of after.notifications) {
    if (seenN.has(n.id)) {
      continue;
    }
    await client.query(
      "INSERT INTO notifications(id,at,to_key,case_id,data) VALUES($1,$2,$3,$4,$5) ON CONFLICT (id) DO NOTHING",
      [n.id, n.at, n.to, n.caseId, JSON.stringify(n)],
    );
  }
  const seenA = new Set(before.audit.map((a) => a.id));
  for (const a of after.audit) {
    if (seenA.has(a.id)) continue;
    await client.query("INSERT INTO audit(id,at,data) VALUES($1,$2,$3) ON CONFLICT (id) DO NOTHING", [a.id, a.at, JSON.stringify(a)]);
  }
  // read-state changes to existing notifications
  for (const n of after.notifications) {
    const old = before.notifications.find((x) => x.id === n.id);
    if (old && old !== n && old.read !== n.read) {
      await client.query("UPDATE notifications SET data=$2 WHERE id=$1", [n.id, JSON.stringify(n)]);
    }
  }
}

async function upsertCase(client: PoolClient, c: Case): Promise<void> {
  let data = c;
  if (c.photo?.startsWith("data:")) {
    await client.query(
      "INSERT INTO photos(case_id,data_url) VALUES($1,$2) ON CONFLICT (case_id) DO UPDATE SET data_url=EXCLUDED.data_url",
      [c.id, c.photo],
    );
    data = { ...c, photo: `/api/photos/${c.id}` };
  }
  const last = data.timeline.length ? data.timeline[data.timeline.length - 1].at : data.createdAt;
  await client.query(
    `INSERT INTO cases(id,animal_id,status,org_id,vet_id,priority,created_at,updated_at,data)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)
     ON CONFLICT (id) DO UPDATE SET status=EXCLUDED.status, org_id=EXCLUDED.org_id, vet_id=EXCLUDED.vet_id,
       priority=EXCLUDED.priority, updated_at=EXCLUDED.updated_at, data=EXCLUDED.data`,
    [data.id, data.animalId, data.status, data.orgId ?? null, data.vetId ?? null, data.priority, data.createdAt, last, JSON.stringify(data)],
  );
}

async function seed(client: PoolClient): Promise<void> {
  const state = buildSeed(Date.now());
  await persist(client, { cases: [], orgs: [], notifications: [], audit: [] }, state);
  const codes = seedCodes();
  for (const o of state.orgs) {
    if (o.kind === "ngo" || o.kind === "vet") {
      await client.query("INSERT INTO org_auth(org_id,code_hash) VALUES($1,$2) ON CONFLICT (org_id) DO NOTHING", [o.id, hashCode(codes.staff)]);
    }
  }
  await client.query("INSERT INTO org_auth(org_id,code_hash) VALUES('admin',$1) ON CONFLICT (org_id) DO NOTHING", [hashCode(codes.admin)]);
}

async function init(): Promise<void> {
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(727001)");
    await client.query(SCHEMA);
    const { rows } = await client.query("SELECT count(*)::int AS n FROM orgs");
    if (rows[0].n === 0) await seed(client);
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

/** Create tables and seed on first use. Safe to call on every request. */
export function ensureSchema(): Promise<void> {
  if (!g.__jrReady) {
    g.__jrReady = init().catch((e) => {
      g.__jrReady = null;
      throw e;
    });
  }
  return g.__jrReady;
}

/** Wipe all data and re-seed sample cases (admin demo tool). */
export async function resetAll(): Promise<void> {
  await ensureSchema();
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(727001)");
    await client.query("TRUNCATE orgs, cases, photos, notifications, audit");
    const state = buildSeed(Date.now());
    await persist(client, { cases: [], orgs: [], notifications: [], audit: [] }, state);
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

export async function rateLimit(key: string, limit: number, windowMs: number): Promise<boolean> {
  await ensureSchema();
  const now = Date.now();
  const { rows } = await pool().query(
    `INSERT INTO rate_limits(key,count,reset_at) VALUES($1,1,$2)
     ON CONFLICT (key) DO UPDATE SET
       count = CASE WHEN rate_limits.reset_at < $3 THEN 1 ELSE rate_limits.count + 1 END,
       reset_at = CASE WHEN rate_limits.reset_at < $3 THEN $2 ELSE rate_limits.reset_at END
     RETURNING count`,
    [key, now + windowMs, now],
  );
  return rows[0].count <= limit;
}
