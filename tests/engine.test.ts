import { test } from "node:test";
import assert from "node:assert/strict";
import { triage } from "../lib/triage.ts";
import { rankResponders } from "../lib/assign.ts";
import { screenReport } from "../lib/fraud.ts";
import { acceptCase, advanceCase, canAdvance, runEscalation, submitCase, addTreatment, assignResources } from "../lib/engine.ts";
import { buildSeed, SEED_ORGS } from "../lib/seed.ts";
import { SLA_MINUTES } from "../lib/triage.ts";

const base = { species: "dog", type: "injured" as const, landmark: "x", reporterName: "t", reporterContact: "c1", lat: 12.935, lng: 77.62 };

test("triage: bleeding + vehicle is critical, stable is lower", () => {
  const hi = triage({ type: "injured", species: "dog", description: "Hit by a car, bleeding heavily and unconscious" });
  assert.equal(hi.priority, "critical");
  const lo = triage({ type: "abandoned", species: "cat", description: "Cat looks stable, walking and eating fine" });
  assert.equal(lo.priority, "low");
});

test("assignment: picks nearest verified+available NGO, skips unverified and declined", () => {
  const c = { lat: 12.98, lng: 77.55, species: "dog", declinedBy: [] as string[], priority: "medium" as const };
  const r = rankResponders(c, SEED_ORGS);
  assert.ok(!r.some((x) => x.org.id === "ngo-5"), "unverified org must be excluded");
  const first = r[0].org.id;
  const r2 = rankResponders({ ...c, declinedBy: [first] }, SEED_ORGS);
  assert.ok(!r2.some((x) => x.org.id === first));
});

test("fraud: flags duplicates and spam", () => {
  const now = Date.now();
  let s = buildSeed(now);
  const { state, caseId } = submitCase(s, { ...base, description: "Dog hit by car, limping badly near signal" }, now);
  const r = screenReport({ type: "injured", description: "Dog hit by car again", lat: 12.9351, lng: 77.6201, hasPhoto: false, reporterContact: "z" }, state.cases, now);
  assert.equal(r.duplicateOf, caseId);
  const spam = screenReport({ type: "other", description: "aaaaaaaaaaaa", lat: 0, lng: 0, hasPhoto: false, reporterContact: "q" }, [], now);
  assert.ok(spam.flags.length >= 2);
});

test("lifecycle: reported -> closed, with guards", () => {
  const now = Date.now();
  let s = buildSeed(now);
  const r = submitCase(s, { ...base, description: "Dog limping badly with a fractured leg on the road" }, now);
  s = r.state;
  const id = r.caseId;
  const org = s.cases.find((c) => c.id === id)!.orgId!;
  s = acceptCase(s, id, org, now + 1000);
  assert.equal(s.cases.find((c) => c.id === id)!.status, "assigned");
  assert.equal(canAdvance(s.cases.find((c) => c.id === id)!).ok, false, "needs a rescuer first");
  s = assignResources(s, id, "A", "V", "ngo", now + 2000);
  s = advanceCase(s, id, "ngo", now + 3000); // rescue
  s = advanceCase(s, id, "ngo", now + 4000); // treatment
  const c = s.cases.find((x) => x.id === id)!;
  assert.equal(c.status, "treatment");
  assert.ok(c.vetId);
  assert.equal(canAdvance(c).ok, false, "needs a diagnosis first");
  s = addTreatment(s, id, c.vetId!, { diagnosis: "d", treatment: "t", medicines: "m", recovery: "stable" }, now + 5000);
  s = advanceCase(s, id, "vet", now + 6000); // recovery
  s = advanceCase(s, id, "ngo", now + 7000); // needs outcome -> no-op
  assert.equal(s.cases.find((x) => x.id === id)!.status, "recovery");
  s = advanceCase(s, id, "ngo", now + 8000, "release");
  s = advanceCase(s, id, "ngo", now + 9000);
  assert.equal(s.cases.find((x) => x.id === id)!.status, "closed");
});

test("escalation: overdue case is re-offered, then goes to authority", () => {
  const now = Date.now();
  let s = buildSeed(now);
  const target = s.cases.find((c) => c.reporterContact === "seed-5")!;
  const sla = (c: { priority: keyof typeof SLA_MINUTES }) => SLA_MINUTES[c.priority];
  const firstOrg = target.orgId;
  s = runEscalation(s, now, sla);
  let t = s.cases.find((c) => c.id === target.id)!;
  assert.equal(t.escalations, 1);
  assert.notEqual(t.orgId, firstOrg);
  s = runEscalation(s, now + 10 * 60_000, sla);
  s = runEscalation(s, now + 20 * 60_000, sla);
  t = s.cases.find((c) => c.id === target.id)!;
  assert.equal(t.escalatedToAuthority, true);
  assert.ok(s.notifications.some((n) => n.to === "admin" && n.caseId === target.id));
});
