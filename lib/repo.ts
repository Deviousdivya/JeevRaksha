import type { PoolClient } from "pg";
import { ensureSchema, persist, pool } from "./db.ts";
import { runEscalation } from "./engine.ts";
import { SLA_MINUTES } from "./triage.ts";
import type { AppState, AuditEntry, Case, Notification, Org } from "./types.ts";

export interface Load {
  caseIds?: string[];
  /** cases still waiting for an NGO to accept (escalation sweep) */
  openReported?: boolean;
  /** cases created at or after this time (duplicate screening) */
  recentSince?: number;
}

const cases = (rows: { data: Case }[]) => rows.map((r) => r.data);

/**
 * Run a pure state transition from lib/engine inside one DB transaction.
 * Matching case rows are locked (FOR UPDATE), so two staff members acting on the same
 * case at once are serialised and the second sees the first one's result.
 */
export async function withState<T>(
  load: Load,
  fn: (s: AppState) => { state: AppState; result: T },
): Promise<T> {
  await ensureSchema();
  const client: PoolClient = await pool().connect();
  try {
    await client.query("BEGIN");
    const orgs = (await client.query("SELECT data FROM orgs ORDER BY id")).rows.map((r) => r.data as Org);
    const found = new Map<string, Case>();
    if (load.caseIds?.length) {
      for (const c of cases((await client.query("SELECT data FROM cases WHERE id = ANY($1) FOR UPDATE", [load.caseIds])).rows)) found.set(c.id, c);
    }
    if (load.openReported) {
      for (const c of cases((await client.query("SELECT data FROM cases WHERE status='reported' FOR UPDATE")).rows)) found.set(c.id, c);
    }
    if (load.recentSince !== undefined) {
      for (const c of cases((await client.query("SELECT data FROM cases WHERE created_at >= $1", [load.recentSince])).rows)) {
        if (!found.has(c.id)) found.set(c.id, c);
      }
    }
    const before: AppState = { cases: [...found.values()], orgs, notifications: [], audit: [] };
    const { state, result } = fn(before);
    await persist(client, before, state);
    await client.query("COMMIT");
    return result;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

export async function readOrgs(): Promise<Org[]> {
  await ensureSchema();
  return (await pool().query("SELECT data FROM orgs ORDER BY id")).rows.map((r) => r.data);
}

export async function readCase(id: string): Promise<Case | null> {
  await ensureSchema();
  const r = await pool().query("SELECT data FROM cases WHERE id=$1", [id]);
  return r.rows[0]?.data ?? null;
}

export async function readCaseByAnimal(animalId: string): Promise<Case | null> {
  await ensureSchema();
  const r = await pool().query("SELECT data FROM cases WHERE animal_id=$1", [animalId]);
  return r.rows[0]?.data ?? null;
}

export async function readAll(opts: { target: string; includeAudit: boolean }) {
  await ensureSchema();
  const p = pool();
  const [o, c, n, a] = await Promise.all([
    p.query("SELECT data FROM orgs ORDER BY id"),
    p.query("SELECT data FROM cases ORDER BY created_at DESC LIMIT 400"),
    p.query("SELECT data FROM notifications WHERE to_key=$1 ORDER BY at DESC LIMIT 40", [opts.target]),
    opts.includeAudit ? p.query("SELECT data FROM audit ORDER BY at DESC LIMIT 100") : Promise.resolve({ rows: [] }),
  ]);
  return {
    orgs: o.rows.map((r) => r.data) as Org[],
    cases: c.rows.map((r) => r.data) as Case[],
    notifications: n.rows.map((r) => r.data) as Notification[],
    audit: a.rows.map((r) => r.data) as AuditEntry[],
  };
}

export async function readOverview(): Promise<{ cases: Case[]; orgs: Org[] }> {
  await ensureSchema();
  const p = pool();
  const [o, c] = await Promise.all([
    p.query("SELECT data FROM orgs ORDER BY id"),
    p.query("SELECT data FROM cases ORDER BY created_at DESC LIMIT 400"),
  ]);
  return { orgs: o.rows.map((r) => r.data), cases: c.rows.map((r) => r.data) };
}

export async function readPhoto(caseId: string): Promise<string | null> {
  await ensureSchema();
  const r = await pool().query("SELECT data_url FROM photos WHERE case_id=$1", [caseId]);
  return r.rows[0]?.data_url ?? null;
}

export async function readCodeHash(orgId: string): Promise<string | null> {
  await ensureSchema();
  const r = await pool().query("SELECT code_hash FROM org_auth WHERE org_id=$1", [orgId]);
  return r.rows[0]?.code_hash ?? null;
}

export async function writeCodeHash(orgId: string, hash: string): Promise<void> {
  await ensureSchema();
  await pool().query("INSERT INTO org_auth(org_id,code_hash) VALUES($1,$2) ON CONFLICT (org_id) DO UPDATE SET code_hash=EXCLUDED.code_hash", [orgId, hash]);
}

const slaFor = (c: { priority: keyof typeof SLA_MINUTES }) => SLA_MINUTES[c.priority];

/**
 * Escalate cases whose NGO offer outlived its SLA. A cheap read decides whether any case is overdue,
 * so the (locking) write transaction only runs when there is real work. Returns how many changed.
 */
export async function sweepEscalations(now = Date.now(), skewMs = 0): Promise<number> {
  await ensureSchema();
  const r = await pool().query("SELECT data FROM cases WHERE status='reported'");
  const overdue = cases(r.rows).filter((c) => !c.accepted && !c.escalatedToAuthority && now + skewMs - c.offeredAt >= slaFor(c) * 60_000);
  if (!overdue.length) return 0;
  return withState({ openReported: true }, (s) => {
    const next = runEscalation(s, now + skewMs, slaFor);
    return { state: next, result: next.cases.filter((c, i) => c !== s.cases[i]).length || overdue.length };
  });
}
