import { Pool, type PoolClient } from "pg";
import { rankResponders } from "./assign.ts";
import { DEMO_PASSWORD, demoEmail } from "./demo.ts";
import { MIGRATIONS, SCHEMA_VERSION } from "./migrations.ts";
import { buildSeed } from "./seed.ts";
import { hashCode } from "./session.ts";
import type { AppState, Case } from "./types.ts";

const g = globalThis as unknown as { __jrPool?: Pool; __jrReady?: Promise<void> | null };

export const dbSchemaVersion = SCHEMA_VERSION;

export function pool(): Pool {
  if (!g.__jrPool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not configured");
    // Per-instance cap. On serverless every instance has its own pool, so (instances x DB_POOL_MAX) must stay under the
    // database's connection limit: always use the provider's pooled (PgBouncer) URL in production.
    const max = Math.min(50, Math.max(1, Number(process.env.DB_POOL_MAX) || 5));
    const p = new Pool({
      connectionString: url,
      max,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 10_000,
      query_timeout: 20_000,
      keepAlive: true,
    });
    // Optional: keep everything in a named schema (staging side by side, or integration tests). Only reliable on a
    // direct (non-pooled) connection, because transaction poolers do not keep session settings.
    const schema = process.env.DB_SCHEMA;
    if (schema) {
      if (!/^[a-z_][a-z0-9_]{0,40}$/.test(schema)) throw new Error("DB_SCHEMA must be a simple lowercase identifier");
      p.on("connect", (c) => void c.query(`SET search_path TO ${schema}`).catch(() => {}));
    }
    // Neon drops idle/suspended connections. Without this handler the 'error' event is unhandled and
    // crashes the function instance, failing whatever request happens to be in flight.
    p.on("error", (e) => console.error("pg pool idle client error:", e.message));
    g.__jrPool = p;
  }
  return g.__jrPool;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS schema_meta (k text PRIMARY KEY, v int NOT NULL);
CREATE TABLE IF NOT EXISTS orgs (id text PRIMARY KEY, data jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS org_auth (org_id text PRIMARY KEY, code_hash text NOT NULL);
CREATE TABLE IF NOT EXISTS users (
  id text PRIMARY KEY,
  email text UNIQUE NOT NULL,
  password_hash text NOT NULL,
  role text NOT NULL,
  org_id text,
  name text NOT NULL,
  disabled boolean NOT NULL DEFAULT false,
  created_at bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS users_org_idx ON users(org_id);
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
ALTER TABLE users ADD COLUMN IF NOT EXISTS pw_changed_at bigint NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS password_resets (
  token_hash text PRIMARY KEY,
  user_id text NOT NULL,
  expires_at bigint NOT NULL,
  used boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS password_resets_user_idx ON password_resets(user_id);
`;

/** Insert or update only the rows that differ between `before` and `after`, using few round trips. */
export async function persist(client: PoolClient, before: AppState, after: AppState): Promise<void> {
  const prevCase = new Map(before.cases.map((c) => [c.id, c]));
  for (const c of after.cases) {
    if (prevCase.get(c.id) !== c) await upsertCase(client, c);
  }
  const prevOrg = new Map(before.orgs.map((o) => [o.id, o]));
  for (const o of after.orgs) {
    if (prevOrg.get(o.id) === o) continue;
    await client.query("INSERT INTO orgs(id,data) VALUES($1,$2) ON CONFLICT (id) DO UPDATE SET data=EXCLUDED.data", [o.id, JSON.stringify(o)]);
  }
  const seenN = new Set(before.notifications.map((n) => n.id));
  const newN = after.notifications.filter((n) => !seenN.has(n.id));
  if (newN.length) {
    await client.query(
      `INSERT INTO notifications(id,at,to_key,case_id,data)
       SELECT id, at, to_key, NULLIF(case_id,''), data::jsonb FROM unnest($1::text[],$2::bigint[],$3::text[],$4::text[],$5::text[]) AS t(id,at,to_key,case_id,data)
       ON CONFLICT (id) DO NOTHING`,
      [newN.map((n) => n.id), newN.map((n) => n.at), newN.map((n) => n.to), newN.map((n) => n.caseId ?? ""), newN.map((n) => JSON.stringify(n))],
    );
  }
  const seenA = new Set(before.audit.map((a) => a.id));
  const newA = after.audit.filter((a) => !seenA.has(a.id));
  if (newA.length) {
    await client.query(
      `INSERT INTO audit(id,at,data)
       SELECT id, at, data::jsonb FROM unnest($1::text[],$2::bigint[],$3::text[]) AS t(id,at,data)
       ON CONFLICT (id) DO NOTHING`,
      [newA.map((a) => a.id), newA.map((a) => a.at), newA.map((a) => JSON.stringify(a))],
    );
  }
}

async function upsertCase(client: PoolClient, c: Case): Promise<void> {
  let data = c;
  if (c.photo?.startsWith("data:")) {
    await client.query("INSERT INTO photos(case_id,data_url) VALUES($1,$2) ON CONFLICT (case_id) DO UPDATE SET data_url=EXCLUDED.data_url", [c.id, c.photo]);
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

async function insertUser(client: PoolClient, u: { id: string; email: string; password: string; role: string; orgId: string | null; name: string }) {
  await client.query(
    "INSERT INTO users(id,email,password_hash,role,org_id,name,created_at) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (email) DO NOTHING",
    [u.id, u.email.toLowerCase(), hashCode(u.password), u.role, u.orgId, u.name, Date.now()],
  );
}

async function seedDemo(client: PoolClient): Promise<void> {
  const state = buildSeed(Date.now());
  await persist(client, { cases: [], orgs: [], notifications: [], audit: [] }, state);
  await createDemoUsers(client, state.orgs.map((o) => ({ id: o.id, kind: o.kind, name: o.name })));
}

async function createDemoUsers(client: PoolClient, orgs: { id: string; kind: string; name: string }[]) {
  for (const o of orgs) {
    if (o.kind === "ngo" || o.kind === "vet") {
      await insertUser(client, { id: `u_${o.id}`, email: demoEmail(o.id), password: DEMO_PASSWORD, role: o.kind, orgId: o.id, name: o.name });
    }
  }
}

function adminCredentials(): { email: string; password: string } {
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  if (email && password) return { email, password };
  if (process.env.NODE_ENV === "production") throw new Error("ADMIN_EMAIL and ADMIN_PASSWORD must be configured");
  return { email: email ?? "admin@jeevraksha.example", password: password ?? "admin-dev-password1" };
}

async function init(): Promise<void> {
  const client = await pool().connect();
  try {
    if (process.env.DB_SCHEMA) await client.query(`CREATE SCHEMA IF NOT EXISTS ${process.env.DB_SCHEMA}`);
    // Fast path: already migrated (one cheap query instead of a dozen DDL statements per cold start).
    const meta = (await client.query("SELECT to_regclass('schema_meta') AS t")).rows[0].t;
    if (meta) {
      const v = (await client.query("SELECT v FROM schema_meta WHERE k='version'")).rows[0]?.v ?? 0;
      if (v >= SCHEMA_VERSION) return;
    }
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(727001)");
    await client.query(SCHEMA);
    const v = (await client.query("SELECT v FROM schema_meta WHERE k='version'")).rows[0]?.v ?? 0;
    if (v < 2) {
      const orgs = (await client.query("SELECT data FROM orgs")).rows.map((r) => r.data);
      if (orgs.length === 0) {
        // A fresh database starts EMPTY (real). Sample data only when explicitly requested for local demos.
        if (process.env.SEED_DEMO === "true") await seedDemo(client);
      } else {
        // Upgrade an existing database: the organisations created so far are the sample network.
        await client.query(`UPDATE orgs SET data = data || '{"demo":true}'::jsonb`);
        await client.query(`UPDATE cases SET data = data || '{"demo":true}'::jsonb`);
        await createDemoUsers(client, orgs);
      }
      const admins = (await client.query("SELECT 1 FROM users WHERE role='admin' LIMIT 1")).rows.length;
      if (!admins) {
        const a = adminCredentials();
        await insertUser(client, { id: "u_admin", email: a.email, password: a.password, role: "admin", orgId: "admin", name: "Administrator" });
      }
    }
    // Versioned migrations after the baseline: each applied once, in order, under the same advisory lock.
    const current = (await client.query("SELECT v FROM schema_meta WHERE k='version'")).rows[0]?.v ?? 0;
    for (const m of MIGRATIONS.filter((x) => x.v > Math.max(current, 3) || (x.v > current && current < 3)).sort((a, b) => a.v - b.v)) {
      await client.query(m.sql);
    }
    await client.query("INSERT INTO schema_meta(k,v) VALUES('version',$1) ON CONFLICT (k) DO UPDATE SET v=EXCLUDED.v", [SCHEMA_VERSION]);
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

/** Create/upgrade tables and seed on first use. Safe to call on every request. */
export function ensureSchema(): Promise<void> {
  if (!g.__jrReady) {
    g.__jrReady = init().catch((e) => {
      g.__jrReady = null;
      throw e;
    });
  }
  return g.__jrReady;
}

/**
 * Remove the sample network: demo organisations, their logins and sample cases. Real cases that were
 * routed to a sample responder are re-offered to the remaining verified NGOs (or the authorities).
 */
export async function removeDemoData(): Promise<{ orgs: number; cases: number }> {
  await ensureSchema();
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(727001)");
    const demoOrgs = (await client.query("SELECT id FROM orgs WHERE data->>'demo'='true'")).rows.map((r) => r.id as string);
    const demoCases = (await client.query("SELECT id FROM cases WHERE data->>'demo'='true'")).rows.map((r) => r.id as string);
    if (demoCases.length) {
      await client.query("DELETE FROM photos WHERE case_id = ANY($1)", [demoCases]);
      await client.query("DELETE FROM notifications WHERE case_id = ANY($1)", [demoCases]);
      await client.query("DELETE FROM cases WHERE id = ANY($1)", [demoCases]);
    }
    if (demoOrgs.length) {
      await client.query("DELETE FROM users WHERE org_id = ANY($1)", [demoOrgs]);
      await client.query("DELETE FROM org_auth WHERE org_id = ANY($1)", [demoOrgs]);
      await client.query("DELETE FROM notifications WHERE to_key = ANY($1)", [demoOrgs.map((id) => `org:${id}`)]);
      const remaining = (await client.query("SELECT data FROM orgs WHERE data->>'demo' IS DISTINCT FROM 'true'")).rows.map((r) => r.data);
      await client.query("DELETE FROM orgs WHERE id = ANY($1)", [demoOrgs]);
      const touched = (await client.query("SELECT data FROM cases WHERE org_id = ANY($1) OR vet_id = ANY($1)", [demoOrgs])).rows.map((r) => r.data as Case);
      const now = Date.now();
      for (const c of touched) {
        const next: Case = { ...c };
        if (demoOrgs.includes(c.vetId ?? "")) next.vetId = undefined;
        if (demoOrgs.includes(c.orgId ?? "")) {
          next.orgId = undefined;
          next.rescuer = undefined;
          next.vehicle = undefined;
          const pick = c.status === "reported" ? rankResponders({ ...c, declinedBy: [] }, remaining)[0] : undefined;
          if (pick) {
            next.orgId = pick.org.id;
            next.offeredAt = now;
            next.timeline = [...c.timeline, { at: now, status: "escalated", text: `Sample responder removed - re-offered to ${pick.org.name}`, by: "system" }];
          } else {
            next.escalatedToAuthority = true;
            next.accepted = false;
            next.timeline = [...c.timeline, { at: now, status: "escalated", text: "Sample responder removed - escalated to the authorities", by: "system" }];
          }
        }
        await upsertCase(client, next);
      }
    }
    await client.query("COMMIT");
    return { orgs: demoOrgs.length, cases: demoCases.length };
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
