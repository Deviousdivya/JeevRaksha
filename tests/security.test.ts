import { test } from "node:test";
import assert from "node:assert/strict";
import { checkCode, createToken, hashCode, verifyToken } from "../lib/session.ts";
import { publicCase, publicOverview, snapshotFor } from "../lib/views.ts";
import { acceptCase, submitCase } from "../lib/engine.ts";
import { buildSeed } from "../lib/seed.ts";

const sess = { role: "ngo" as const, orgId: "ngo-1", name: "Paws & Hearts Rescue" };

test("session token: round-trips, rejects tampering and expiry", () => {
  const now = Date.now();
  const t = createToken(sess, now);
  assert.deepEqual(verifyToken(t, now + 1000), sess);
  assert.equal(verifyToken(t, now + 13 * 60 * 60 * 1000), null, "expired");
  const [p, sig] = t.split(".");
  const forged = Buffer.from(JSON.stringify({ ...sess, role: "admin", exp: now + 1e9 })).toString("base64url");
  assert.equal(verifyToken(`${forged}.${sig}`, now), null, "payload swap must fail");
  assert.equal(verifyToken(`${p}.AAAA`, now), null);
  assert.equal(verifyToken(undefined), null);
});

test("access codes: hashed, verified", () => {
  const h = hashCode("secret-code");
  assert.ok(!h.includes("secret-code"));
  assert.ok(checkCode("secret-code", h));
  assert.ok(!checkCode("wrong", h));
});

test("public view never exposes reporter identity or internal flags", () => {
  const now = Date.now();
  const r = submitCase(buildSeed(now), { species: "dog", type: "injured", description: "Dog bleeding heavily on the road", lat: 12.93, lng: 77.62, landmark: "x", reporterName: "Secret Person", reporterContact: "9999988888" }, now);
  const c = r.state.cases.find((x) => x.id === r.caseId)!;
  const text = JSON.stringify(publicCase(c, r.state.orgs));
  assert.ok(!text.includes("Secret Person") && !text.includes("9999988888"));
  assert.ok(!text.includes("flags") && !text.includes("declinedBy"));
  const ov = JSON.stringify(publicOverview(r.state.cases, r.state.orgs));
  assert.ok(!ov.includes("bleeding"), "overview carries no free text");
});

test("console snapshot is scoped per role and hides contact until accepted", () => {
  const now = Date.now();
  let s = buildSeed(now);
  const r = submitCase(s, { species: "dog", type: "injured", description: "Dog limping badly near the signal", lat: 12.935, lng: 77.62, landmark: "x", reporterName: "Reporter", reporterContact: "9000000001" }, now);
  s = r.state;
  const c = s.cases.find((x) => x.id === r.caseId)!;
  const all = { orgs: s.orgs, cases: s.cases, notifications: s.notifications, audit: s.audit };
  const owner = { role: "ngo" as const, orgId: c.orgId!, name: "n" };
  const other = { role: "ngo" as const, orgId: s.orgs.find((o) => o.kind === "ngo" && o.id !== c.orgId)!.id, name: "o" };

  const before = snapshotFor(owner, all).cases.find((x) => x.id === c.id)!;
  assert.equal(before.reporterContact, "", "contact hidden before accept");
  const accepted = acceptCase(s, c.id, c.orgId!, now + 1);
  const after = snapshotFor(owner, { ...all, cases: accepted.cases }).cases.find((x) => x.id === c.id)!;
  assert.equal(after.reporterContact, "9000000001", "contact visible to the accepting NGO");
  const seenByOther = snapshotFor(other, { ...all, cases: accepted.cases }).cases.find((x) => x.id === c.id)!;
  assert.equal(seenByOther.reporterContact, "");
  assert.equal(seenByOther.description, "");

  const vet = snapshotFor({ role: "vet", orgId: "vet-1", name: "v" }, all);
  assert.ok(vet.cases.every((x) => x.vetId === "vet-1"), "vet sees only referred patients");
  assert.equal(vet.audit.length, 0);
  const admin = snapshotFor({ role: "admin", orgId: "admin", name: "a" }, all);
  assert.ok(admin.audit.length > 0 && admin.cases.length === s.cases.length);
});
