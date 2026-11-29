import { randomBytes } from "node:crypto";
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

// ---------------------------------------------------------------- users & registration

export interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  role: "ngo" | "vet" | "admin";
  org_id: string | null;
  name: string;
  disabled: boolean;
  created_at: string;
}

export async function findUserByEmail(email: string): Promise<UserRow | null> {
  await ensureSchema();
  const r = await pool().query("SELECT * FROM users WHERE email=$1", [email.trim().toLowerCase()]);
  return r.rows[0] ?? null;
}

export async function findUserById(id: string): Promise<UserRow | null> {
  await ensureSchema();
  const r = await pool().query("SELECT * FROM users WHERE id=$1", [id]);
  return r.rows[0] ?? null;
}

export async function listUsers() {
  await ensureSchema();
  const r = await pool().query("SELECT id,email,role,org_id,name,disabled,created_at FROM users ORDER BY created_at DESC LIMIT 300");
  return r.rows as { id: string; email: string; role: string; org_id: string | null; name: string; disabled: boolean; created_at: string }[];
}

export async function setUserPassword(id: string, hash: string): Promise<void> {
  await ensureSchema();
  await pool().query("UPDATE users SET password_hash=$2 WHERE id=$1", [id, hash]);
}

export async function setUserDisabled(id: string, disabled: boolean): Promise<void> {
  await ensureSchema();
  await pool().query("UPDATE users SET disabled=$2 WHERE id=$1", [id, disabled]);
}

export async function createAdminUser(email: string, name: string, passwordHash: string): Promise<{ ok: boolean; error?: string }> {
  await ensureSchema();
  const r = await pool().query(
    "INSERT INTO users(id,email,password_hash,role,org_id,name,created_at) VALUES($1,$2,$3,'admin','admin',$4,$5) ON CONFLICT (email) DO NOTHING",
    [`u_${randomBytes(6).toString("hex")}`, email.trim().toLowerCase(), passwordHash, name, Date.now()],
  );
  return r.rowCount ? { ok: true } : { ok: false, error: "That email is already registered" };
}

export interface Registration {
  kind: "ngo" | "vet";
  name: string;
  registration: string;
  contactName: string;
  email: string;
  phone: string;
  address: string;
  lat: number;
  lng: number;
  species: string[];
  rescuers: string[];
  vehicles: string[];
  passwordHash: string;
}

/** Create a pending organisation and its first login in one transaction, and alert the administrators. */
export async function registerOrganisation(r: Registration): Promise<{ ok: true; orgId: string; userId: string } | { ok: false; error: string }> {
  await ensureSchema();
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    const email = r.email.trim().toLowerCase();
    if ((await client.query("SELECT 1 FROM users WHERE email=$1", [email])).rows.length) {
      await client.query("ROLLBACK");
      return { ok: false, error: "An account with this email already exists. Try signing in." };
    }
    const dupReg = await client.query("SELECT 1 FROM orgs WHERE lower(data->>'registration') = lower($1) AND data->>'demo' IS DISTINCT FROM 'true'", [r.registration]);
    if (dupReg.rows.length) {
      await client.query("ROLLBACK");
      return { ok: false, error: "An organisation with this registration number is already registered." };
    }
    const now = Date.now();
    const orgId = `${r.kind}-${randomBytes(4).toString("hex")}`;
    const userId = `u_${randomBytes(6).toString("hex")}`;
    const org: Org = {
      id: orgId,
      name: r.name,
      kind: r.kind,
      lat: r.lat,
      lng: r.lng,
      verified: false,
      available: true,
      species: r.species.length ? r.species : ["all"],
      rescuers: r.rescuers,
      vehicles: r.vehicles,
      registration: r.registration,
      contactName: r.contactName,
      email,
      phone: r.phone,
      address: r.address,
      createdAt: now,
    };
    await client.query("INSERT INTO orgs(id,data) VALUES($1,$2)", [orgId, JSON.stringify(org)]);
    await client.query("INSERT INTO users(id,email,password_hash,role,org_id,name,created_at) VALUES($1,$2,$3,$4,$5,$6,$7)", [userId, email, r.passwordHash, r.kind, orgId, r.name, now]);
    const note: Notification = { id: `n_${randomBytes(6).toString("hex")}`, at: now, to: "admin", caseId: "", text: `New ${r.kind === "ngo" ? "NGO" : "veterinary"} application: ${r.name}`, read: false };
    await client.query("INSERT INTO notifications(id,at,to_key,case_id,data) VALUES($1,$2,$3,NULL,$4)", [note.id, now, "admin", JSON.stringify(note)]);
    const log: AuditEntry = { id: `a_${randomBytes(6).toString("hex")}`, at: now, actor: r.name, action: "org.register", detail: `${r.name} (${r.registration})` };
    await client.query("INSERT INTO audit(id,at,data) VALUES($1,$2,$3)", [log.id, now, JSON.stringify(log)]);
    await client.query("COMMIT");
    return { ok: true, orgId, userId };
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}
