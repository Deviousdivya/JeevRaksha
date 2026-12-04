import { test } from "node:test";
import assert from "node:assert/strict";
import { acceptCase, advanceCase, assignResources, confirmReached, markReceived, recordLocation, startTrip, stopTrip, submitCase, ARRIVE_RADIUS_M } from "../lib/engine.ts";
import { buildSeed } from "../lib/seed.ts";
import { publicCase } from "../lib/views.ts";
import type { AppState } from "../lib/types.ts";

const ANIMAL = { lat: 12.9345, lng: 77.6101 };
const base = { species: "dog", type: "injured" as const, landmark: "x", reporterName: "R", reporterContact: "9000000001", ...ANIMAL };

/** A case that an NGO has accepted and assigned, ready for a rescue trip. */
function accepted(now = Date.now()) {
  let s = buildSeed(now);
  const r = submitCase(s, { ...base, description: "Dog limping badly near the signal on the main road" }, now);
  s = r.state;
  const id = r.caseId;
  const org = s.cases.find((c) => c.id === id)!.orgId!;
  s = acceptCase(s, id, org, now + 1000);
  s = assignResources(s, id, "Arjun", "Van", "ngo", now + 2000);
  return { s, id, org, now };
}
const get = (s: AppState, id: string) => s.cases.find((c) => c.id === id)!;
// ~1 degree of latitude is 111 km; offset helper in metres north of the animal
const north = (m: number) => ({ lat: ANIMAL.lat + m / 111_320, lng: ANIMAL.lng });

test("trip: only an accepted case can start sharing; starting twice does not spam the timeline", () => {
  const now = Date.now();
  let s = buildSeed(now);
  const r = submitCase(s, { ...base, description: "Dog limping badly near the signal on the main road" }, now);
  assert.equal(startTrip(r.state, r.caseId, "NGO", now), r.state, "not accepted yet -> no-op");
  const a = accepted(now);
  const one = startTrip(a.s, a.id, "Paws & Hearts", now + 3000);
  assert.equal(get(one, a.id).trip?.active, true);
  assert.equal(get(one, a.id).timeline.filter((t) => /started the trip/.test(t.text)).length, 1);
  const two = startTrip(one, a.id, "Paws & Hearts", now + 4000);
  assert.equal(two, one, "already active -> no change");
  assert.ok(one.notifications.some((n) => n.to === `citizen:${a.id}` && /on the way/.test(n.text)));
});

test("live fixes: ignored before a trip, stored during, trail is thinned and capped", () => {
  const a = accepted();
  const f = (m: number, t = 0) => ({ ...north(m), acc: 15, at: a.now + t });
  assert.equal(recordLocation(a.s, a.id, f(5000), a.now + 5000), a.s, "no active trip -> ignored");
  let s = startTrip(a.s, a.id, "NGO", a.now + 3000);
  s = recordLocation(s, a.id, f(5000), a.now + 4000);
  assert.ok(get(s, a.id).live);
  assert.equal(Math.round(get(s, a.id).live!.lat * 1e4), Math.round(north(5000).lat * 1e4));
  assert.equal(get(s, a.id).trip!.trail.length, 1);
  s = recordLocation(s, a.id, { ...north(4996), acc: 15, at: 0 }, a.now + 6000); // moved ~4 m in 2 s -> thinned out
  assert.equal(get(s, a.id).trip!.trail.length, 1, "tiny movement does not grow the trail");
  s = recordLocation(s, a.id, f(4900), a.now + 8000); // moved 100 m -> kept
  assert.equal(get(s, a.id).trip!.trail.length, 2);
  for (let i = 0; i < 300; i++) s = recordLocation(s, a.id, f(4800 - i * 5), a.now + 9000 + i * 25_000);
  assert.ok(get(s, a.id).trip!.trail.length <= 120, "trail is capped");
  const bad = recordLocation(s, a.id, { lat: 999, lng: 0, acc: 5, at: 0 }, a.now + 9_999_999);
  assert.equal(bad, s, "invalid coordinates are rejected");
});

test("arrival is detected automatically, once, and a poor GPS fix cannot fake it", () => {
  const a = accepted();
  let s = startTrip(a.s, a.id, "NGO", a.now + 3000);
  s = recordLocation(s, a.id, { ...north(2000), acc: 10, at: 0 }, a.now + 4000);
  assert.equal(get(s, a.id).trip!.arrivedAt, undefined, "2 km away is not arrived");
  s = recordLocation(s, a.id, { ...north(30), acc: 400, at: 0 }, a.now + 5000);
  assert.equal(get(s, a.id).trip!.arrivedAt, undefined, "a 400 m-accuracy fix proves nothing");
  assert.ok(ARRIVE_RADIUS_M >= 50);
  s = recordLocation(s, a.id, { ...north(40), acc: 12, at: 0 }, a.now + 6000);
  const c = get(s, a.id);
  assert.ok(c.trip!.arrivedAt);
  assert.equal(c.trip!.phase, "on_scene");
  assert.ok(c.timeline.some((t) => /arrived at the location/.test(t.text)));
  assert.ok(s.notifications.some((n) => n.to === `citizen:${a.id}` && /arrived/.test(n.text)));
  const again = recordLocation(s, a.id, { ...north(20), acc: 10, at: 0 }, a.now + 7000);
  assert.equal(get(again, a.id).timeline.filter((t) => /arrived at the location/.test(t.text)).length, 1, "arrival is only announced once");
});

test("rescuer confirms they reached the animal; handing over to a vet ends tracking and clears the position", () => {
  const a = accepted();
  let s = startTrip(a.s, a.id, "NGO", a.now + 3000);
  s = recordLocation(s, a.id, { ...north(3000), acc: 10, at: 0 }, a.now + 4000);
  s = confirmReached(s, a.id, "Arjun", a.now + 5000);
  const c = get(s, a.id);
  assert.ok(c.trip!.reachedAnimalAt && c.trip!.arrivedAt, "confirming also marks arrival");
  assert.ok(c.timeline.some((t) => /Arjun reached the animal/.test(t.text)));
  assert.equal(confirmReached(s, a.id, "Arjun", a.now + 6000), s, "second confirmation is a no-op");

  s = advanceCase(s, a.id, "NGO", a.now + 7000); // assigned -> rescue
  s = advanceCase(s, a.id, "NGO", a.now + 8000); // rescue -> treatment
  const after = get(s, a.id);
  assert.equal(after.status, "treatment");
  assert.equal(after.live, undefined, "no tracking after handover");
  assert.equal(after.trip!.active, false);
  assert.ok(after.trip!.reachedAnimalAt, "the journey record is kept");
  assert.equal(recordLocation(s, a.id, { ...north(10), acc: 5, at: 0 }, a.now + 9000), s, "late GPS fixes are ignored");
});

test("pausing the trip stops sharing and removes the live position", () => {
  const a = accepted();
  let s = startTrip(a.s, a.id, "NGO", a.now + 3000);
  s = recordLocation(s, a.id, { ...north(1000), acc: 10, at: 0 }, a.now + 4000);
  s = stopTrip(s, a.id);
  assert.equal(get(s, a.id).live, undefined);
  assert.equal(get(s, a.id).trip!.active, false);
  s = startTrip(s, a.id, "NGO", a.now + 6000);
  assert.equal(get(s, a.id).trip!.active, true, "can resume");
  assert.equal(get(s, a.id).timeline.filter((t) => /started the trip/.test(t.text)).length, 1, "resume does not duplicate the start event");
});

test("privacy: strangers see a blurred live position, the reporter sees the exact one, and stale or ended trips show nothing", () => {
  const a = accepted();
  let s = startTrip(a.s, a.id, "NGO", a.now + 3000);
  s = recordLocation(s, a.id, { lat: 12.987654321, lng: 77.612345678, acc: 8, at: 0 }, a.now + 4000);
  s = recordLocation(s, a.id, { lat: 12.986, lng: 77.6115, acc: 8, at: 0 }, a.now + 30_000);
  const c = get(s, a.id);
  const stranger = publicCase(c, s.orgs, false, a.now + 31_000);
  assert.equal(stranger.live!.exact, false);
  assert.equal(stranger.live!.lat, 12.986, "rounded to 3 decimals (~100 m)");
  assert.equal(stranger.trail, undefined, "no breadcrumb trail for strangers");
  const owner = publicCase(c, s.orgs, true, a.now + 31_000);
  assert.equal(owner.live!.exact, true);
  assert.equal(owner.live!.lat, 12.986);
  assert.equal(owner.trail!.length, 2);
  assert.equal(owner.trail![0][0], 12.98765, "5 decimals for the reporter");
  assert.equal(publicCase(c, s.orgs, true, a.now + 4000 + 11 * 60_000).live, undefined, "a position older than 10 minutes is not shown");
  assert.equal(publicCase(get(stopTrip(s, a.id), a.id), s.orgs, true, a.now + 31_000).live, undefined, "nothing once sharing stops");
  assert.ok(!JSON.stringify(publicCase(c, s.orgs, false)).includes("12.98765432"), "exact coordinates never reach strangers");
});

test("vet confirms the animal arrived at the clinic: only the referred vet, only once, only in treatment", () => {
  const a = accepted();
  let s = advanceCase(a.s, a.id, "NGO", a.now + 3000);
  s = advanceCase(s, a.id, "NGO", a.now + 4000);
  const c = get(s, a.id);
  assert.equal(c.status, "treatment");
  assert.ok(c.vetId);
  const other = s.orgs.find((o) => o.kind === "vet" && o.id !== c.vetId)!.id;
  assert.equal(markReceived(s, a.id, other, a.now + 5000), s, "a different vet cannot confirm");
  const ok = markReceived(s, a.id, c.vetId!, a.now + 5000);
  assert.ok(get(ok, a.id).receivedAt);
  assert.ok(get(ok, a.id).timeline.some((t) => /Animal received at/.test(t.text)));
  assert.ok(ok.notifications.some((n) => n.to === `citizen:${a.id}` && /arrived at/.test(n.text)));
  assert.equal(markReceived(ok, a.id, c.vetId!, a.now + 6000), ok, "second confirmation is a no-op");
});
