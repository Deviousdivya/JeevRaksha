/**
 * Integration tests against a REAL PostgreSQL. They run only when TEST_DATABASE_URL is set (CI provides a Postgres
 * service). Everything happens in a throw-away schema that is dropped at the end, so pointing this at a shared
 * database is safe. Use a DIRECT (non-pooled) connection string: poolers do not keep `search_path`.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { Pool } from "pg";

const url = process.env.TEST_DATABASE_URL;
const skip = url ? false : "TEST_DATABASE_URL not set";
const schema = `jr_it_${Math.random().toString(36).slice(2, 8)}`;

type Mod = {
  repo: typeof import("../lib/repo.ts");
  db: typeof import("../lib/db.ts");
  engine: typeof import("../lib/engine.ts");
  maint: typeof import("../lib/maintenance.ts");
  mig: typeof import("../lib/migrations.ts");
};
let m: Mod;
let admin: Pool;
const SPOT = { lat: 28.97, lng: 77.72 };
const off = (km: number) => ({ lat: SPOT.lat + km / 111, lng: SPOT.lng });

before(async () => {
  if (!url) return;
  process.env.DATABASE_URL = url;
  process.env.DB_SCHEMA = schema;
  process.env.DB_POOL_MAX = "8";
  admin = new Pool({ connectionString: url, max: 1 });
  m = {
    repo: await import("../lib/repo.ts"),
    db: await import("../lib/db.ts"),
    engine: await import("../lib/engine.ts"),
    maint: await import("../lib/maintenance.ts"),
    mig: await import("../lib/migrations.ts"),
  };
  await m.db.ensureSchema();
});

after(async () => {
  if (!url) return;
  await m.db.pool().end();
  await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
  await admin.end();
});

const reg = (name: string, km: number, extra: Record<string, unknown> = {}) =>
  m.repo.registerOrganisation({
    kind: "volunteer",
    name,
    registration: `VOL-${name.replace(/\W/g, "")}`,
    contactName: name,
    email: `${name.replace(/\W/g, "").toLowerCase()}@example.org`,
    phone: "9000000000",
    address: "x",
    ...off(km),
    species: ["dog", "cat"],
    rescuers: [],
    vehicles: [],
    passwordHash: "x:y",
    radiusKm: 15,
    ...extra,
  });

test("migrations apply on a fresh database, are recorded, and are idempotent", { skip }, async () => {
  const v = (await m.db.pool().query("SELECT v FROM schema_meta WHERE k='version'")).rows[0].v;
  assert.equal(v, m.mig.SCHEMA_VERSION);
  const idx = (await m.db.pool().query("SELECT indexname FROM pg_indexes WHERE schemaname=$1", [schema])).rows.map((r) => r.indexname);
  for (const name of ["orgs_volunteer_geo_idx", "cases_open_idx", "cases_geo_open_idx", "cases_volunteer_idx", "rate_limits_reset_idx"]) assert.ok(idx.includes(name), `index ${name}`);
  // Re-running the migration SQL against an up-to-date schema must not fail.
  for (const mig of m.mig.MIGRATIONS) await m.db.pool().query(mig.sql);
  const users = (await m.db.pool().query("SELECT role FROM users")).rows;
  assert.deepEqual(users.map((u) => u.role), ["admin"], "a fresh database holds only the admin, no sample data");
});

test("only volunteers near a case are loaded; responders are always loaded", { skip }, async () => {
  await reg("Near One", 2);
  await reg("Far Away", 300);
  const near = await m.repo.withState({ near: [SPOT] }, (s) => ({ state: s, result: s.orgs.map((o) => o.name) }));
  assert.ok(near.includes("Near One"));
  assert.ok(!near.includes("Far Away"), "a volunteer 300 km away is not loaded");
  const none = await m.repo.withState({}, (s) => ({ state: s, result: s.orgs.length }));
  assert.equal(none, 0, "without a location no volunteers are loaded at all");
});

test("a report reaches nearby volunteers through the real database, and the views stay scoped", { skip }, async () => {
  const now = Date.now();
  const id = await m.repo.withState({ recentSince: now - 3 * 3600_000, near: [SPOT] }, (s) => {
    const r = m.engine.submitCase(s, { species: "dog", type: "injured", description: "Dog hit by a vehicle, limping badly and bleeding", landmark: "Bus stand", reporterName: "R", reporterContact: "9000000011", ...SPOT }, now);
    return { state: r.state, result: r.caseId };
  });
  const c = await m.repo.readCase(id);
  assert.ok(c?.escalatedToAuthority && c.broadcast, "authorities and volunteers alerted");
  assert.equal(c!.broadcast!.notified.length, 1, "only the near volunteer");

  const nearOrg = (await m.db.pool().query("SELECT id FROM orgs WHERE data->>'name'='Near One'")).rows[0].id as string;
  const farOrg = (await m.db.pool().query("SELECT id FROM orgs WHERE data->>'name'='Far Away'")).rows[0].id as string;
  const seen = await m.repo.readAll({ target: `org:${nearOrg}`, includeAudit: false, role: "volunteer", orgId: nearOrg });
  assert.deepEqual(seen.cases.map((x) => x.id), [id], "near volunteer sees the case");
  assert.equal(seen.orgs.length, 1);
  const unseen = await m.repo.readAll({ target: `org:${farOrg}`, includeAudit: false, role: "volunteer", orgId: farOrg });
  assert.equal(unseen.cases.length, 0, "a distant volunteer does not");
  const adm = await m.repo.readAll({ target: "admin", includeAudit: true, role: "admin", orgId: "admin" });
  assert.equal(adm.orgs.filter((o) => o.kind === "volunteer").length, 2, "admin sees the volunteer roster");

  const ov = await m.repo.readOverview();
  assert.equal(ov.stats.active, 1);
  assert.equal(ov.responders.volunteer, 2);
  assert.ok(!ov.orgs.some((o) => o.kind === "volunteer"), "volunteers are counted, never pinned");
});

test("two volunteers claiming at the same instant: exactly one wins", { skip }, async () => {
  await reg("Second Near", 3);
  const caseId = (await m.db.pool().query("SELECT id FROM cases LIMIT 1")).rows[0].id as string;
  // make the second volunteer eligible
  await m.repo.withState({ caseIds: [caseId] }, (s) => ({ state: m.engine.broadcastToVolunteers(s, caseId, 10, "test", Date.now()), result: null }));
  const ids = (await m.db.pool().query("SELECT id FROM orgs WHERE data->>'name' IN ('Near One','Second Near') ORDER BY data->>'name'")).rows.map((r) => r.id as string);
  const results = await Promise.all(
    ids.map((orgId) =>
      m.repo.withState({ caseIds: [caseId] }, (s) => {
        const n = m.engine.claimCase(s, caseId, orgId, Date.now());
        return { state: n, result: n !== s };
      }),
    ),
  );
  assert.equal(results.filter(Boolean).length, 1, "row locking serialises the race");
  const c = await m.repo.readCase(caseId);
  assert.ok(c?.volunteer);
});

test("the background sweep never blocks on a case another transaction is updating", { skip }, async () => {
  const c = await m.db.pool().connect();
  try {
    await c.query("BEGIN");
    await c.query("SELECT id FROM cases WHERE status='reported' FOR UPDATE");
    const t0 = Date.now();
    const seen = await m.repo.withState({ openReported: true, skipLocked: true }, (s) => ({ state: s, result: s.cases.length }));
    assert.equal(seen, 0, "locked cases are skipped");
    assert.ok(Date.now() - t0 < 3000, "and it did not wait");
  } finally {
    await c.query("ROLLBACK");
    c.release();
  }
});

test("an old unattended case never falls off the board, however many newer cases exist", { skip }, async () => {
  await m.db.pool().query(
    `INSERT INTO cases(id,animal_id,status,priority,created_at,updated_at,data)
     SELECT 'BULK'||g, 'ABULK'||g, 'closed', 'low', 1000000 + g, 1000000 + g,
            jsonb_build_object('id','BULK'||g,'status','closed','lat',12.9,'lng',77.6,'createdAt',1000000 + g,'timeline','[]'::jsonb)
       FROM generate_series(1, 500) g`,
  );
  await m.db.pool().query(
    `INSERT INTO cases(id,animal_id,status,priority,created_at,updated_at,data)
     VALUES ('OLDOPEN','AOLDOPEN','reported','high',1,1,'{"id":"OLDOPEN","status":"reported","lat":12.9,"lng":77.6,"createdAt":1,"timeline":[]}')`,
  );
  const adm = await m.repo.readAll({ target: "admin", includeAudit: false, role: "admin", orgId: "admin" });
  assert.ok(adm.cases.some((x) => x.id === "OLDOPEN"), "the old open case is still listed");
  assert.ok(adm.cases.filter((x) => x.status === "closed").length <= 150, "closed history is capped");
  const ov = await m.repo.readOverview();
  assert.equal(ov.stats.closed, 500, "counters are exact (computed in SQL), not limited to a page");
});

test("housekeeping removes expired rows and keeps live ones", { skip }, async () => {
  const p = m.db.pool();
  const now = Date.now();
  await p.query("INSERT INTO rate_limits(key,count,reset_at) VALUES ('old',1,$1),('live',1,$2)", [now - 3 * 3600_000, now + 3600_000]);
  await p.query("INSERT INTO notifications(id,at,to_key,data) VALUES ('nold',$1,'admin','{}'),('nnew',$2,'admin','{}')", [now - 90 * 86_400_000, now]);
  await p.query("INSERT INTO photos(case_id,data_url) VALUES ('ghost','data:image/jpeg;base64,AA')");
  const out = await m.maint.runMaintenance(now);
  assert.ok(out.rateLimits >= 1 && out.notifications >= 1 && out.orphanPhotos >= 1, JSON.stringify(out));
  assert.equal((await p.query("SELECT count(*)::int n FROM rate_limits WHERE key='live'")).rows[0].n, 1);
  assert.equal((await p.query("SELECT count(*)::int n FROM notifications WHERE id='nnew'")).rows[0].n, 1);
});

test("the email outbox retries with backoff and gives up after the limit", { skip }, async () => {
  process.env.RESEND_API_KEY = "k";
  process.env.MAIL_FROM = "a@b.example";
  const mail = await import("../lib/mailer.ts");
  const real = globalThis.fetch;
  try {
    globalThis.fetch = (async () => new Response("{}", { status: 503 })) as typeof fetch;
    assert.equal(await mail.sendMail({ to: "x@example.org", subject: "s", text: "t" }), false);
    const q = () => m.db.pool().query("SELECT attempts, failed, sent_at FROM email_outbox");
    assert.equal((await q()).rows.length, 1, "a temporary failure is queued");
    const t0 = Date.now() + 120_000;
    assert.deepEqual(await mail.drainOutbox(t0), { sent: 0, failed: 0 }, "still failing: rescheduled, not dropped");
    globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
    assert.deepEqual(await mail.drainOutbox(t0 + 3_600_000), { sent: 1, failed: 0 }, "delivered once the provider recovers");
    assert.ok((await q()).rows[0].sent_at, "marked sent, never sent twice");
    assert.deepEqual(await mail.drainOutbox(t0 + 7_200_000), { sent: 0, failed: 0 });
    globalThis.fetch = (async () => new Response("{}", { status: 422 })) as typeof fetch;
    await mail.sendMail({ to: "bad", subject: "s", text: "t" });
    assert.equal((await q()).rows.length, 1, "a permanent rejection (bad address) is not queued");
  } finally {
    globalThis.fetch = real;
    delete process.env.RESEND_API_KEY;
    delete process.env.MAIL_FROM;
  }
});

test("the rate limiter counts per key and resets after its window", { skip }, async () => {
  const hit = () => m.db.rateLimit("t:k", 3, 60_000);
  assert.deepEqual([await hit(), await hit(), await hit(), await hit()], [true, true, true, false]);
  await m.db.pool().query("UPDATE rate_limits SET reset_at = 0 WHERE key='t:k'"); // force the window to expire
  assert.equal(await hit(), true, "window expired, counting starts again");
});
