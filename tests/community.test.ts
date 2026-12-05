import { test } from "node:test";
import assert from "node:assert/strict";
import {
  rebroadcastWaiting,
  acceptCase,
  addMessage,
  adminCloseCase,
  broadcastToVolunteers,
  claimCase,
  eligibleVolunteers,
  MAX_ACTIVE_CLAIMS,
  recordLocation,
  reporterEscalate,
  reporterResolve,
  runEscalation,
  submitCase,
  volunteerStep,
} from "../lib/engine.ts";
import { buildSeed } from "../lib/seed.ts";
import { SLA_MINUTES } from "../lib/triage.ts";
import { publicCase, snapshotFor } from "../lib/views.ts";
import type { AppState, Case, Org } from "../lib/types.ts";

// An animal near Meerut: far from every sample NGO, so the NGO ladder has nobody to offer it to.
const SPOT = { lat: 28.97, lng: 77.72 };
const off = (km: number) => ({ lat: SPOT.lat + km / 111, lng: SPOT.lng });
const vol = (id: string, name: string, km: number, over: Partial<Org> = {}): Org => ({
  id,
  name,
  kind: "volunteer",
  ...off(km),
  verified: false,
  available: true,
  species: ["dog", "cat", "bird", "other"],
  rescuers: [],
  vehicles: [],
  registration: `VOL-${id}`,
  radiusKm: 15,
  hasVehicle: true,
  ...over,
});
const base = { species: "dog", type: "injured" as const, landmark: "Near the bus stand", reporterName: "Reporter", reporterContact: "9000000011", ...SPOT };

function setup(extra: Org[], desc = "Dog hit by a vehicle, limping badly and bleeding from the leg", species = "dog") {
  const now = Date.now();
  const s0: AppState = { ...buildSeed(now), orgs: [...buildSeed(now).orgs, ...extra] };
  const r = submitCase(s0, { ...base, species, description: desc }, now);
  return { s: r.state, id: r.caseId, now };
}
const get = (s: AppState, id: string): Case => s.cases.find((c) => c.id === id)!;

test("no NGO covers the area: the case goes to the authorities AND nearby eligible volunteers are alerted in parallel", () => {
  const { s, id } = setup([vol("va", "Priya Sharma", 2), vol("vb", "Far Away", 30, { radiusKm: 40 }), vol("vc", "Cat Only", 3, { species: ["cat"] })]);
  const c = get(s, id);
  assert.equal(c.escalatedToAuthority, true);
  assert.ok(c.broadcast, "opened to volunteers");
  assert.equal(c.broadcast!.radiusKm, 10);
  assert.deepEqual(c.broadcast!.notified, ["va"], "only the in-range volunteer who handles dogs is alerted");
  assert.ok(s.notifications.some((n) => n.to === "org:va" && /needs help/.test(n.text)));
  assert.ok(!s.notifications.some((n) => n.to === "org:vb" || n.to === "org:vc"));
  assert.ok(c.timeline.some((t) => /community volunteers within 10 km/.test(t.text)));
});

test("safety gate: unverified volunteers never get snakes, wildlife, large animals or aggressive/venomous cases", () => {
  const unverified = vol("va", "Newbie", 1, { species: ["all"] });
  const verified = vol("vv", "Trained", 1, { verified: true, species: ["all"] });
  for (const species of ["snake", "wildlife", "cow", "monkey", "buffalo", "horse"]) {
    const { s, id } = setup([unverified, verified], "Animal in the compound, needs help", species);
    const ids = eligibleVolunteers(get(s, id), s.orgs, 40).map((v) => v.org.id);
    assert.ok(!ids.includes("va"), `${species}: unverified excluded`);
    assert.ok(ids.includes("vv"), `${species}: a verified volunteer is eligible`);
  }
  const { s, id } = setup([unverified], "Dog is aggressive and biting people near the market");
  assert.equal(eligibleVolunteers(get(s, id), s.orgs, 40).length, 0, "aggressive/biting text is hazardous");
  const calm = setup([unverified], "Small puppy shivering under a parked car");
  assert.equal(eligibleVolunteers(get(calm.s, calm.id), calm.s.orgs, 40).length, 1);
  const paused = setup([vol("vp", "Paused", 1, { available: false })]);
  assert.equal(eligibleVolunteers(get(paused.s, paused.id), paused.s.orgs, 40).length, 0, "paused volunteers are never alerted");
});

test("claiming: first volunteer wins, range and limits are enforced, nothing to claim until broadcast", () => {
  const { s, id, now } = setup([vol("va", "Priya Sharma", 2), vol("vb", "Rohit Verma", 3), vol("vf", "Too Far", 12, { radiusKm: 5 })]);
  const a = claimCase(s, id, "va", now + 1000);
  assert.equal(get(a, id).volunteer?.orgId, "va");
  assert.ok(get(a, id).timeline.some((t) => /Community volunteer Priya is going to check/.test(t.text)));
  assert.ok(a.notifications.some((n) => n.to === `citizen:${id}` && /Priya/.test(n.text)));
  assert.equal(claimCase(a, id, "vb", now + 2000), a, "second volunteer cannot take an already-claimed case");
  assert.equal(claimCase(s, id, "vf", now + 1000), s, "outside the volunteer's own range");
  assert.equal(claimCase({ ...s, volunteerLoad: { vb: MAX_ACTIVE_CLAIMS } }, id, "vb", now + 1000).cases.find((c) => c.id === id)!.volunteer, undefined, "maximum open claims reached");

  const noBroadcast = { ...s, cases: s.cases.map((c) => (c.id === id ? { ...c, broadcast: undefined } : c)) };
  assert.equal(claimCase(noBroadcast, id, "va", now), noBroadcast, "cannot claim a case that was never opened to volunteers");

  const ngoTakes = acceptCase({ ...s, cases: s.cases.map((c) => (c.id === id ? { ...c, orgId: s.orgs[0].id, escalatedToAuthority: false } : c)) }, id, s.orgs[0].id, now);
  assert.equal(claimCase(ngoTakes, id, "va", now), ngoTakes, "no volunteer claim once an NGO has the case");
});

test("a volunteer's journey: on my way -> live GPS -> arrival -> on scene -> helped, then the reporter resolves", () => {
  const { s: s0, id, now } = setup([vol("va", "Priya Sharma", 2)]);
  let s = claimCase(s0, id, "va", now + 1000);
  assert.equal(volunteerStep(s, id, "vx", "en_route", "", now), s, "someone else's case");
  s = volunteerStep(s, id, "va", "en_route", "", now + 2000);
  assert.equal(get(s, id).volunteer!.status, "en_route");
  assert.equal(get(s, id).trip?.active, true, "starting the journey starts live tracking");
  assert.equal(get(s, id).trip?.by, "volunteer");
  s = recordLocation(s, id, { ...off(0.02), acc: 10, at: 0 }, now + 3000);
  assert.ok(get(s, id).live, "GPS accepted even though the case is still 'reported'");
  assert.ok(get(s, id).trip!.arrivedAt, "arrival detected within range");
  s = volunteerStep(s, id, "va", "on_scene", "", now + 4000);
  assert.equal(get(s, id).volunteer!.status, "on_scene");
  assert.equal(volunteerStep(s, id, "va", "helped", "", now + 5000), s, "a note is required");
  s = volunteerStep(s, id, "va", "helped", "Took the dog to a vet on Hapur Road", now + 6000);
  const c = get(s, id);
  assert.equal(c.volunteer!.status, "helped");
  assert.equal(c.trip!.active, false, "tracking stops once helped");
  assert.ok(s.notifications.some((n) => n.to === `citizen:${id}` && /confirm if the animal is safe/.test(n.text)));
  s = reporterResolve(s, id, "safe", now + 7000);
  assert.equal(get(s, id).status, "closed");
  assert.ok(s.notifications.some((n) => n.to === "org:va" && /resolved/.test(n.text)), "the volunteer is thanked");
});

test("reporter can only resolve while no NGO is working the case; admin can always close with a reason", () => {
  const { s, id, now } = setup([vol("va", "Priya", 2)]);
  const ngo = { ...s, cases: s.cases.map((c) => (c.id === id ? { ...c, accepted: true, status: "assigned" as const, orgId: "ngo-1" } : c)) };
  assert.equal(reporterResolve(ngo, id, "safe", now), ngo, "NGO owns the closure once engaged");
  const closed = adminCloseCase(ngo, id, "Duplicate of another report", "admin@x.example", now);
  assert.equal(get(closed, id).status, "closed");
  assert.ok(get(closed, id).timeline.some((t) => /Closed by administrator: Duplicate/.test(t.text)));
  assert.ok(closed.notifications.some((n) => n.to === `citizen:${id}` && /Duplicate/.test(n.text)));
  assert.equal(adminCloseCase(closed, id, "again", "a", now), closed, "already closed");
});

test("release: the volunteer is excluded for good, the case is reopened and re-broadcast to others", () => {
  const { s: s0, id, now } = setup([vol("va", "Priya Sharma", 2), vol("vb", "Rohit Verma", 4, { radiusKm: 15 })]);
  assert.deepEqual(get(s0, id).broadcast!.notified.sort(), ["va", "vb"]);
  let s = claimCase(s0, id, "va", now + 1000);
  s = volunteerStep(s, id, "va", "release", "no vehicle", now + 2000);
  const c = get(s, id);
  assert.equal(c.volunteer, undefined);
  assert.deepEqual(c.broadcast!.excluded, ["va"]);
  assert.ok(c.timeline.some((t) => /could not continue/.test(t.text)));
  assert.equal(claimCase(s, id, "va", now + 3000), s, "a volunteer who released cannot re-claim");
  assert.equal(claimCase(s, id, "vb", now + 3000).cases.find((x) => x.id === id)!.volunteer?.orgId, "vb", "the next volunteer can");
});

test("reporter escalation widens the volunteer circle tier by tier, alerts only NEW people, and is rate limited", () => {
  const { s: s0, id, now } = setup([vol("near", "Near", 2), vol("mid", "Mid", 18, { radiusKm: 40 }), vol("far", "Far", 35, { radiusKm: 40 })]);
  assert.deepEqual(get(s0, id).broadcast!.notified, ["near"]);
  let s = reporterEscalate(s0, id, now + 60_000);
  assert.equal(get(s, id).broadcast!.radiusKm, 25);
  assert.deepEqual(get(s, id).broadcast!.notified.sort(), ["mid", "near"]);
  assert.equal(s.notifications.filter((n) => n.to === "org:near").length, 1, "the volunteer already alerted is not alerted twice");
  assert.ok(s.notifications.some((n) => n.to === "admin" && /asking for more help/.test(n.text)));
  assert.equal(reporterEscalate(s, id, now + 90_000), s, "rate limited to once per 3 minutes");
  s = reporterEscalate(s, id, now + 5 * 60_000);
  assert.equal(get(s, id).broadcast!.radiusKm, 40);
  assert.deepEqual(get(s, id).broadcast!.notified.sort(), ["far", "mid", "near"]);
  assert.equal(broadcastToVolunteers(s, id, 40, "again", now + 9 * 60_000), s, "nothing new to alert");
});

test("a ghost claim cannot block help: a volunteer who never sets off is released after 15 minutes", () => {
  const { s: s0, id, now } = setup([vol("va", "Priya Sharma", 2), vol("vb", "Rohit Verma", 3)]);
  const s = claimCase(s0, id, "va", now + 1000);
  const sla = (c: Case) => SLA_MINUTES[c.priority];
  assert.equal(get(runEscalation(s, now + 10 * 60_000, sla), id).volunteer?.orgId, "va", "still within the grace period");
  const later = runEscalation(s, now + 16 * 60_000, sla);
  assert.equal(get(later, id).volunteer, undefined, "released");
  assert.ok(get(later, id).timeline.some((t) => /could not continue/.test(t.text)));
  assert.ok(get(later, id).broadcast!.excluded.includes("va"));
});

test("privacy: volunteers see animals and a masked chat, never the reporter's identity; the public sees only a first name", () => {
  const { s: s0, id, now } = setup([vol("va", "Priya Sharma", 2), vol("vb", "Rohit Verma", 3)]);
  let s = addMessage(s0, id, "reporter", "The dog is by the blue gate", "Reporter", now + 500);
  const all = { orgs: s.orgs, cases: s.cases, notifications: s.notifications, audit: s.audit };
  const sess = (orgId: string) => ({ role: "volunteer" as const, orgId, name: "x", userId: "u", email: "v@x.example" });

  const open = snapshotFor(sess("va"), all);
  const seen = open.cases.find((c) => c.id === id)!;
  assert.ok(seen, "an eligible volunteer sees the open case");
  assert.equal(seen.reporterContact + seen.reporterName, "");
  assert.deepEqual(seen.messages, [], "the chat is hidden until they claim it");
  assert.deepEqual(open.orgs.map((o) => o.id), ["va"], "volunteers see only their own profile");
  assert.equal(open.audit.length, 0);

  s = claimCase(s, id, "va", now + 1000);
  const mine = snapshotFor(sess("va"), { orgs: s.orgs, cases: s.cases, notifications: [], audit: [] }).cases.find((c) => c.id === id)!;
  assert.equal(mine.messages!.length, 1, "after claiming, the masked chat is visible");
  assert.equal(mine.reporterContact, "", "but never the phone number");
  assert.equal(snapshotFor(sess("vb"), { orgs: s.orgs, cases: s.cases, notifications: [], audit: [] }).cases.find((c) => c.id === id), undefined, "another volunteer no longer sees a claimed case");

  const pub = publicCase(get(s, id), s.orgs);
  assert.equal(pub.volunteer?.firstName, "Priya");
  assert.ok(!JSON.stringify(pub).includes("Sharma"), "surname never goes public");
});

test("a volunteer who joins LATER is offered cases that were already waiting; older cases are backfilled", () => {
  const { s: s0, id, now } = setup([]);
  assert.deepEqual(get(s0, id).broadcast!.notified, [], "nobody to alert at the time");
  const joined: AppState = { ...s0, orgs: [...s0.orgs, vol("late", "Late Joiner", 3)] };
  const s = rebroadcastWaiting(joined, now + 60_000);
  assert.deepEqual(get(s, id).broadcast!.notified, ["late"]);
  assert.ok(s.notifications.some((n) => n.to === "org:late"));
  assert.equal(rebroadcastWaiting(s, now + 120_000), s, "calling again alerts nobody twice");

  // a case escalated before volunteers existed (no broadcast field) is backfilled by the sweep
  const legacy: AppState = { ...joined, cases: joined.cases.map((c) => (c.id === id ? { ...c, broadcast: undefined } : c)) };
  const swept = runEscalation(legacy, now + 180_000, (c) => SLA_MINUTES[c.priority]);
  assert.deepEqual(get(swept, id).broadcast!.notified, ["late"]);
});
