import { createHash, randomBytes } from "node:crypto";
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
    // Active-case count per responder, so dispatch can balance workload instead of piling onto the nearest NGO.
    const loadRows = await client.query(
      "SELECT org_id, count(*)::int AS n FROM cases WHERE status <> 'closed' AND data->>'accepted'='true' AND org_id IS NOT NULL GROUP BY org_id",
    );
    const orgLoad: Record<string, number> = Object.fromEntries(loadRows.rows.map((r) => [r.org_id as string, r.n as number]));
    const volRows = await client.query(
      "SELECT data->'volunteer'->>'orgId' AS v, count(*)::int AS n FROM cases WHERE status <> 'closed' AND data->'volunteer'->>'status' IN ('claimed','en_route','on_scene') GROUP BY 1",
    );
    const volunteerLoad: Record<string, number> = Object.fromEntries(volRows.rows.filter((x) => x.v).map((x) => [x.v as string, x.n as number]));
    const before: AppState = { cases: [...found.values()], orgs, notifications: [], audit: [], load: orgLoad, volunteerLoad };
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
export async function sweepEscalations(now = Date.now(), skewMs = 0, origin = ""): Promise<number> {
  await ensureSchema();
  if (origin) void import("./volunteerAlerts.ts").then((m) => m.sendPendingVolunteerEmails(origin)).catch(() => {});
  const r = await pool().query("SELECT data FROM cases WHERE status='reported'");
  const overdue = cases(r.rows).filter(
    (c) => (!c.accepted && !c.escalatedToAuthority && now + skewMs - c.offeredAt >= slaFor(c) * 60_000) || (c.volunteer?.status === "claimed" && now + skewMs - c.volunteer.claimedAt > 15 * 60_000) ||
      (c.escalatedToAuthority && !c.accepted && !c.volunteer && !c.broadcast),
  );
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
  await pool().query("UPDATE users SET password_hash=$2, pw_changed_at=$3 WHERE id=$1", [id, hash, Date.now()]);
  activeCache.delete(id);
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
  kind: "ngo" | "vet" | "volunteer";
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
  radiusKm?: number;
  hasVehicle?: boolean;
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
      species: r.species.length ? r.species : r.kind === "volunteer" ? ["dog", "cat", "bird", "other"] : ["all"],
      radiusKm: r.kind === "volunteer" ? r.radiusKm ?? 15 : undefined,
      hasVehicle: r.kind === "volunteer" ? !!r.hasVehicle : undefined,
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
    const note: Notification = { id: `n_${randomBytes(6).toString("hex")}`, at: now, to: "admin", caseId: "", text: r.kind === "volunteer" ? `New community volunteer: ${r.name}` : `New ${r.kind === "ngo" ? "NGO" : "veterinary"} application: ${r.name}`, read: false };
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

// ---------------------------------------------------------------- session validity

const activeCache = new Map<string, { ok: boolean; pw: number; until: number }>();

/**
 * Signed cookies are stateless, so on every staff request we also confirm the account still exists, is not
 * disabled, and the password has not changed since the session was issued. Cached for a few seconds per instance.
 */
export async function isSessionValid(userId: string, iat: number): Promise<boolean> {
  let hit = activeCache.get(userId);
  if (!hit || hit.until < Date.now()) {
    await ensureSchema();
    const row = (await pool().query("SELECT disabled, pw_changed_at FROM users WHERE id=$1", [userId])).rows[0];
    hit = { ok: !!row && !row.disabled, pw: row ? Number(row.pw_changed_at) : 0, until: Date.now() + 8000 };
    if (activeCache.size > 2000) activeCache.clear();
    activeCache.set(userId, hit);
  }
  return hit.ok && iat >= hit.pw;
}

export function forgetSessionCache(userId: string): void {
  activeCache.delete(userId);
}

// ---------------------------------------------------------------- password reset tokens

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

export async function createResetToken(userId: string): Promise<string> {
  await ensureSchema();
  const token = randomBytes(32).toString("base64url");
  await pool().query("DELETE FROM password_resets WHERE user_id=$1 OR expires_at < $2", [userId, Date.now()]);
  await pool().query("INSERT INTO password_resets(token_hash,user_id,expires_at) VALUES($1,$2,$3)", [sha(token), userId, Date.now() + 60 * 60 * 1000]);
  return token;
}

/** Atomically consume a reset token; returns the user id when it was valid and unused. */
export async function consumeResetToken(token: string): Promise<string | null> {
  await ensureSchema();
  const r = await pool().query(
    "UPDATE password_resets SET used=true WHERE token_hash=$1 AND used=false AND expires_at > $2 RETURNING user_id",
    [sha(token), Date.now()],
  );
  return r.rows[0]?.user_id ?? null;
}

// ---------------------------------------------------------------- privacy: retention

/** Blank reporter PII on cases closed longer than `days` ago. Runs at most once per 6 hours. */
export async function maybePurgePersonalData(days: number): Promise<number> {
  await ensureSchema();
  const nowMin = Math.floor(Date.now() / 60000);
  const last = (await pool().query("SELECT v FROM schema_meta WHERE k='last_purge'")).rows[0]?.v ?? 0;
  if (nowMin - last < 360) return 0;
  await pool().query("INSERT INTO schema_meta(k,v) VALUES('last_purge',$1) ON CONFLICT (k) DO UPDATE SET v=EXCLUDED.v", [nowMin]);
  const cutoff = Date.now() - days * 86_400_000;
  const r = await pool().query(
    `UPDATE cases SET data = (data - 'reporterEmail' - 'reporterKeyHash') || jsonb_build_object('reporterName','','reporterContact','','messages','[]'::jsonb)
     WHERE status='closed' AND (data->>'closedAt')::bigint < $1 AND (data->>'reporterContact' <> '' OR data ? 'reporterEmail' OR jsonb_array_length(COALESCE(data->'messages','[]'::jsonb)) > 0)`,
    [cutoff],
  );
  return r.rowCount ?? 0;
}
