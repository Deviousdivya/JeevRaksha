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
  /** skip cases another transaction has locked instead of waiting (the background sweep) */
  skipLocked?: boolean;
  /** organisations to load by id even if they are not near any loaded case (profile edits, approvals) */
  orgIds?: string[];
  /** places a case is about to be created at, so the volunteers around them are loaded */
  near?: { lat: number; lng: number }[];
}

/** Volunteers within this many km of a case are loaded with it (alert radius tops out at 40 km). */
const VOLUNTEER_LOAD_KM = 42;

type Q = { query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }> }; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Bounding boxes (deduplicated, capped) around points, as parallel arrays for a single SQL unnest. */
function boxes(points: { lat: number; lng: number }[], km: number) {
  const seen = new Set<string>();
  const out = { latMin: [] as number[], latMax: [] as number[], lngMin: [] as number[], lngMax: [] as number[] };
  for (const p of points) {
    const key = `${Math.round(p.lat * 10)}:${Math.round(p.lng * 10)}`;
    if (seen.has(key) || seen.size >= 400) continue;
    seen.add(key);
    const dLat = km / 111;
    const dLng = km / (111 * Math.max(0.2, Math.cos((p.lat * Math.PI) / 180)));
    out.latMin.push(p.lat - dLat);
    out.latMax.push(p.lat + dLat);
    out.lngMin.push(p.lng - dLng);
    out.lngMax.push(p.lng + dLng);
  }
  return out;
}

/**
 * Responding organisations (NGOs, vets, shelters, authorities) are always loaded: there are few and every dispatch
 * decision needs them. Volunteers can number in the thousands, so only those near a relevant case (or named
 * explicitly) are loaded, via the geo index.
 */
async function loadOrgs(q: Q, points: { lat: number; lng: number }[], ids: string[]): Promise<Org[]> {
  const b = boxes(points, VOLUNTEER_LOAD_KM);
  const r = await q.query(
    `SELECT data FROM orgs
      WHERE kind IS DISTINCT FROM 'volunteer' OR id = ANY($1::text[])
         OR EXISTS (SELECT 1 FROM unnest($2::float8[],$3::float8[],$4::float8[],$5::float8[]) AS b(a,z,c,d)
                    WHERE orgs.lat BETWEEN b.a AND b.z AND orgs.lng BETWEEN b.c AND b.d)
      ORDER BY id`,
    [ids, b.latMin, b.latMax, b.lngMin, b.lngMax],
  );
  return r.rows.map((x) => x.data as Org);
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
    const found = new Map<string, Case>();
    if (load.caseIds?.length) {
      for (const c of cases((await client.query("SELECT data FROM cases WHERE id = ANY($1) FOR UPDATE", [load.caseIds])).rows)) found.set(c.id, c);
    }
    if (load.openReported) {
      const lock = load.skipLocked ? "FOR UPDATE SKIP LOCKED" : "FOR UPDATE";
      for (const c of cases((await client.query(`SELECT data FROM cases WHERE status='reported' ${lock}`)).rows)) found.set(c.id, c);
    }
    if (load.recentSince !== undefined) {
      for (const c of cases((await client.query("SELECT data FROM cases WHERE created_at >= $1", [load.recentSince])).rows)) {
        if (!found.has(c.id)) found.set(c.id, c);
      }
    }
    const orgs = await loadOrgs(
      client,
      [...[...found.values()].map((c) => ({ lat: c.lat, lng: c.lng })), ...(load.near ?? [])],
      [...(load.orgIds ?? []), ...[...found.values()].map((c) => c.volunteer?.orgId).filter((x): x is string => !!x)],
    );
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

let respCache: { at: number; rows: Org[] } | null = null;
/** NGOs, vets, shelters and authorities (never volunteers): the few organisations a case view needs to name. Cached 5 s. */
export async function readResponders(): Promise<Org[]> {
  if (respCache && Date.now() - respCache.at < 5000) return respCache.rows;
  await ensureSchema();
  const rows = (await pool().query("SELECT data FROM orgs WHERE kind IS DISTINCT FROM 'volunteer' ORDER BY id")).rows.map((r) => r.data as Org);
  respCache = { at: Date.now(), rows };
  return rows;
}

export async function readOrg(id: string): Promise<Org | null> {
  await ensureSchema();
  return (await pool().query("SELECT data FROM orgs WHERE id=$1", [id])).rows[0]?.data ?? null;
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

export async function readAll(opts: { target: string; includeAudit: boolean; role: "admin" | "ngo" | "vet" | "volunteer"; orgId: string }) {
  await ensureSchema();
  const p = pool();
  const empty = { rows: [] as { data: unknown }[] };
  let orgsQ: Promise<{ rows: { data: unknown }[] }>;
  let casesQ: Promise<{ rows: { data: unknown }[] }>;
  if (opts.role === "volunteer") {
    // A volunteer's whole world: their own profile, the cases they hold, and open cases inside their own range.
    const me = (await p.query("SELECT data FROM orgs WHERE id=$1", [opts.orgId])).rows[0]?.data as Org | undefined;
    orgsQ = Promise.resolve(me ? { rows: [{ data: me }] } : empty);
    const b = me ? boxes([{ lat: me.lat, lng: me.lng }], Math.min(41, (me.radiusKm ?? 15) + 1)) : null;
    casesQ = b
      ? p.query(
          `SELECT data FROM cases WHERE status <> 'closed'
             AND (data->'volunteer'->>'orgId' = $1 OR (data ? 'broadcast' AND lat BETWEEN $2 AND $3 AND lng BETWEEN $4 AND $5))
           ORDER BY created_at DESC LIMIT 300`,
          [opts.orgId, b.latMin[0], b.latMax[0], b.lngMin[0], b.lngMax[0]],
        )
      : Promise.resolve(empty);
  } else {
    orgsQ =
      opts.role === "admin"
        ? p.query(`(SELECT data FROM orgs WHERE kind IS DISTINCT FROM 'volunteer')
                   UNION ALL (SELECT data FROM orgs WHERE kind='volunteer' ORDER BY (data->>'createdAt')::bigint DESC NULLS LAST LIMIT 300)`)
        : p.query("SELECT data FROM orgs WHERE kind IS DISTINCT FROM 'volunteer' ORDER BY id");
    // Every open case (so none ever drops off the board), plus the most recent closed ones for history.
    casesQ = p.query(
      `SELECT data FROM (
          (SELECT created_at, data FROM cases WHERE status <> 'closed' ORDER BY created_at DESC LIMIT 1000)
          UNION ALL
          (SELECT created_at, data FROM cases WHERE status = 'closed' ORDER BY created_at DESC LIMIT 150)
        ) t ORDER BY created_at DESC`,
    );
  }
  const [o, c, n, a] = await Promise.all([
    orgsQ,
    casesQ,
    p.query("SELECT data FROM notifications WHERE to_key=$1 ORDER BY at DESC LIMIT 40", [opts.target]),
    opts.includeAudit ? p.query("SELECT data FROM audit ORDER BY at DESC LIMIT 100") : Promise.resolve(empty),
  ]);
  return {
    orgs: o.rows.map((r) => r.data) as Org[],
    cases: c.rows.map((r) => r.data) as Case[],
    notifications: n.rows.map((r) => r.data) as Notification[],
    audit: a.rows.map((r) => r.data) as AuditEntry[],
  };
}

/** Everything the public map and counters need, computed in SQL so the numbers stay correct at any volume. */
export async function readOverview() {
  await ensureSchema();
  const p = pool();
  const since = Date.now() - 90 * 86_400_000;
  const [o, c, s, rs] = await Promise.all([
    p.query("SELECT data FROM orgs WHERE kind IN ('ngo','vet','shelter') AND data->>'verified'='true' ORDER BY id"),
    p.query("SELECT data FROM cases WHERE status <> 'closed' ORDER BY created_at DESC LIMIT 1000"),
    p.query(
      `SELECT count(*) FILTER (WHERE status <> 'closed')::int AS active,
              count(*) FILTER (WHERE status <> 'closed' AND priority = 'critical')::int AS critical,
              count(*) FILTER (WHERE status = 'closed')::int AS closed,
              COALESCE(avg(((data->>'firstResponseAt')::bigint - created_at) / 60000.0) FILTER (WHERE data ? 'firstResponseAt' AND created_at > $1), 0)::float AS avg
         FROM cases`,
      [since],
    ),
    p.query(
      `SELECT count(*) FILTER (WHERE kind='ngo' AND data->>'verified'='true')::int AS ngo,
              count(*) FILTER (WHERE kind='vet' AND data->>'verified'='true')::int AS vet,
              count(*) FILTER (WHERE kind='shelter' AND data->>'verified'='true')::int AS shelter,
              count(*) FILTER (WHERE kind='volunteer' AND data->>'available'='true')::int AS volunteer
         FROM orgs`,
    ),
  ]);
  const st = s.rows[0];
  return {
    cases: c.rows.map((x) => x.data as Case),
    orgs: o.rows.map((x) => x.data as Org),
    stats: { active: st.active as number, critical: st.critical as number, closed: st.closed as number, avgResponseMin: st.avg as number },
    responders: rs.rows[0] as { ngo: number; vet: number; shelter: number; volunteer: number },
  };
}

export async function readPhoto(caseId: string): Promise<string | null> {
  await ensureSchema();
  const r = await pool().query("SELECT data_url FROM photos WHERE case_id=$1", [caseId]);
  return r.rows[0]?.data_url ?? null;
}


const slaFor = (c: { priority: keyof typeof SLA_MINUTES }) => SLA_MINUTES[c.priority];

/** Run follow-up work after the HTTP response is sent (serverless platforms freeze un-awaited promises). */
export async function runAfterResponse(fn: () => Promise<unknown>): Promise<void> {
  try {
    const { after } = await import("next/server");
    after(() => fn().catch((e) => console.error(JSON.stringify({ level: "error", msg: "background task failed", error: (e as Error).message }))));
  } catch {
    void fn().catch(() => {});
  }
}

let lastSweep = 0;
/**
 * Pages poll constantly; the sweep must not run per poll. At most once per 10 s per instance (the scheduled job in
 * /api/cron/escalate is the real guarantee), and the sweep itself skips cases that are mid-update.
 */
export async function sweepIfDue(origin = ""): Promise<number> {
  const t = Date.now();
  if (t - lastSweep < 10_000) return 0;
  lastSweep = t;
  return sweepEscalations(t, 0, origin);
}

/**
 * Escalate cases whose NGO offer outlived its SLA. A cheap read decides whether any case is overdue,
 * so the (locking) write transaction only runs when there is real work. Returns how many changed.
 */
export async function sweepEscalations(now = Date.now(), skewMs = 0, origin = ""): Promise<number> {
  await ensureSchema();
  if (origin) await runAfterResponse(() => import("./volunteerAlerts.ts").then((m) => m.sendPendingVolunteerEmails(origin)));
  const r = await pool().query("SELECT data FROM cases WHERE status='reported'");
  const overdue = cases(r.rows).filter(
    (c) => (!c.accepted && !c.escalatedToAuthority && now + skewMs - c.offeredAt >= slaFor(c) * 60_000) || (c.volunteer?.status === "claimed" && now + skewMs - c.volunteer.claimedAt > 15 * 60_000) ||
      (c.escalatedToAuthority && !c.accepted && !c.volunteer && !c.broadcast),
  );
  if (!overdue.length) return 0;
  return withState({ openReported: true, skipLocked: true }, (s) => {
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
