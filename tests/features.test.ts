import { test } from "node:test";
import assert from "node:assert/strict";
import { assessWithClaude, normaliseAssessment } from "../lib/aitriage.ts";
import { rankResponders, explainMatch } from "../lib/assign.ts";
import { addMessage, applyAiAssessment, eraseReporterData, submitCase } from "../lib/engine.ts";
import { coverageGaps, dailyTrend, detectClusters, forecastHotspots } from "../lib/insights.ts";
import { mailHtml } from "../lib/mailer.ts";
import { hashKey, keyMatches, newReporterKey } from "../lib/reporterKey.ts";
import { buildSeed, SEED_ORGS } from "../lib/seed.ts";
import { isJpegDataUrl } from "../lib/validate.ts";
import { publicCase, snapshotFor } from "../lib/views.ts";
import type { Case } from "../lib/types.ts";

const base = { species: "dog", type: "injured" as const, landmark: "x", reporterName: "Secret Name", reporterContact: "9000000099", lat: 12.935, lng: 77.62 };
const mk = (over: Partial<Case>): Case => ({ ...buildSeed(Date.now()).cases[0], ...over });

test("dispatch is load-aware: an idle NGO beats a slightly nearer busy one, and the match is explained", () => {
  const probe = { lat: 12.9345, lng: 77.6101, species: "dog", declinedBy: [] as string[], priority: "medium" as const };
  const ranked = rankResponders(probe, SEED_ORGS);
  const nearest = ranked[0];
  const second = ranked[1];
  const busy = rankResponders(probe, SEED_ORGS, [], { [nearest.org.id]: 8 });
  assert.notEqual(busy[0].org.id, nearest.org.id, "8 concurrent cases should push the nearest NGO down");
  assert.equal(busy[0].org.id, second.org.id);
  assert.match(explainMatch(busy[0], "dog"), /km away/);
  // critical cases still favour distance over workload
  const crit = rankResponders({ ...probe, priority: "critical" }, SEED_ORGS, [], { [nearest.org.id]: 2 });
  assert.equal(crit[0].org.id, nearest.org.id);
});

test("masked messaging: both directions, notifications, length cap, closed cases rejected", () => {
  const now = Date.now();
  let s = buildSeed(now);
  const r = submitCase(s, { ...base, description: "Dog limping badly near the signal on the main road" }, now);
  s = r.state;
  const id = r.caseId;
  s = addMessage(s, id, "reporter", "  The dog moved   to the park gate  ", "Reporter", now + 1);
  s = addMessage(s, id, "responder", "On our way", "Paws & Hearts", now + 2);
  s = addMessage(s, id, "reporter", "x".repeat(900), "Reporter", now + 3);
  const c = s.cases.find((x) => x.id === id)!;
  assert.equal(c.messages!.length, 3);
  assert.equal(c.messages![0].text, "The dog moved to the park gate");
  assert.equal(c.messages![2].text.length, 500);
  assert.ok(s.notifications.some((n) => n.to === `org:${c.orgId}` && /message/i.test(n.text)));
  assert.ok(s.notifications.some((n) => n.to === `citizen:${id}`));
  assert.equal(addMessage(s, id, "reporter", "   ", "R", now).cases.find((x) => x.id === id)!.messages!.length, 3, "blank ignored");
  const closed = { ...s, cases: s.cases.map((x) => (x.id === id ? { ...x, status: "closed" as const } : x)) };
  assert.equal(addMessage(closed, id, "reporter", "hi", "R", now).cases.find((x) => x.id === id)!.messages!.length, 3, "closed case rejects messages");
});

test("AI review can only RAISE urgency, flags mismatches, and applies once", () => {
  const now = Date.now();
  let s = buildSeed(now);
  const r = submitCase(s, { ...base, type: "sick", description: "Cat sitting near the wall looks a bit tired" }, now);
  s = r.state;
  const before = s.cases.find((x) => x.id === r.caseId)!;
  const ai = { model: "m", at: now, severity: 88, confidence: 0.9, speciesSeen: "dog", speciesMatches: false, injuries: ["open wound"], hazards: [], summary: "Dog with a deep open wound", language: "English", looksReal: true };
  const up = applyAiAssessment(s, r.caseId, ai, ["Keep the area quiet"], now + 1);
  const c = up.cases.find((x) => x.id === r.caseId)!;
  assert.equal(c.priority, "critical");
  assert.ok(c.score >= 88 && c.score > before.score);
  assert.ok(c.flags.some((f) => /appears to show dog/.test(f)));
  assert.ok(up.notifications.some((n) => n.to === "admin" && /CRITICAL/.test(n.text)));
  assert.equal(applyAiAssessment(up, r.caseId, { ...ai, severity: 5 }, [], now + 2).cases.find((x) => x.id === r.caseId)!.score, c.score, "second review is ignored");
  const low = applyAiAssessment(s, r.caseId, { ...ai, severity: 3, speciesMatches: true, looksReal: false }, [], now + 1).cases.find((x) => x.id === r.caseId)!;
  assert.equal(low.score, before.score, "a low AI score never lowers urgency");
  assert.ok(low.flags.some((f) => /not look like a genuine/.test(f)));
});

test("AI output is sanitised and bounded; no API key means null (never throws)", async () => {
  const out = normaliseAssessment(
    { looks_like_real_animal_incident: true, species_seen: "dog<script>", species_matches_report: true, severity: 400, confidence: -3, visible_injuries: ["a".repeat(200)], hazards: [], english_summary: "x\u0000y   z", language_detected: "Hindi", immediate_advice: ["1", "2", "3", "4", "5"] },
    1,
  );
  assert.equal(out.assessment.severity, 100);
  assert.equal(out.assessment.confidence, 0);
  assert.ok(!/[<>\u0000]/.test(out.assessment.speciesSeen + out.assessment.summary));
  assert.equal(out.assessment.injuries[0].length, 60);
  assert.equal(out.advice.length, 3);
  const saved = process.env.ANTHROPIC_API_KEY;
  delete process.env.ANTHROPIC_API_KEY;
  assert.equal(await assessWithClaude({ type: "injured", species: "dog", description: "hurt" }), null);
  if (saved) process.env.ANTHROPIC_API_KEY = saved;
});

test("privacy: reporter key authorises by hash; erasure removes every personal field; secrets never leave in views", () => {
  const key = newReporterKey();
  assert.ok(key.length >= 12);
  const c = mk({ reporterKeyHash: hashKey(key) });
  assert.ok(keyMatches(c, key));
  assert.ok(!keyMatches(c, "wrong-key-value"));
  assert.ok(!keyMatches(c, undefined));
  assert.ok(!keyMatches({ reporterKeyHash: undefined }, key));

  const now = Date.now();
  const s0 = buildSeed(now);
  const r = submitCase(s0, { ...base, description: "Dog bleeding badly near the signal", reporterEmail: "a@b.example", reporterKeyHash: hashKey(key), photo: "data:image/jpeg;base64,/9j/4AAQ" }, now);
  const s = addMessage(r.state, r.caseId, "reporter", "hello", "R", now + 1);
  const owner = s.cases.find((x) => x.id === r.caseId)!;
  const admin = snapshotFor({ role: "admin", orgId: "admin", name: "a", userId: "u", email: "a@x.example" }, { orgs: s.orgs, cases: s.cases, notifications: [], audit: [] });
  assert.ok(admin.cases.every((x) => x.reporterKeyHash === undefined), "even admins never receive key hashes");
  assert.ok(!JSON.stringify(publicCase(owner, s.orgs)).match(/a@b\.example|Secret Name|9000000099|hello/), "public view carries no PII or messages");
  const erased = eraseReporterData(s, r.caseId, now + 2).cases.find((x) => x.id === r.caseId)!;
  assert.equal(erased.reporterName + erased.reporterContact, "");
  assert.equal(erased.reporterEmail, undefined);
  assert.equal(erased.photo, undefined);
  assert.deepEqual(erased.messages, []);
  assert.ok(erased.timeline.some((t) => /erased/.test(t.text)));
});

test("uploads: only real JPEGs within the size limit", () => {
  const ok = "data:image/jpeg;base64," + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46]).toString("base64");
  assert.ok(isJpegDataUrl(ok, 1000));
  assert.ok(!isJpegDataUrl(ok, 10), "too large");
  assert.ok(!isJpegDataUrl("data:image/jpeg;base64," + Buffer.from("<script>alert(1)</script>").toString("base64"), 1000), "not a JPEG");
  assert.ok(!isJpegDataUrl("data:image/png;base64,AAAA", 1000));
  assert.ok(!isJpegDataUrl(42, 1000));
});

test("insights: mass-incident clusters, forecast, coverage gaps and trend", () => {
  const now = Date.parse("2026-11-20T15:00:00Z");
  const at = (min: number, lat: number, lng: number, over: Partial<Case> = {}) =>
    mk({ id: `T${min}${lat}`, createdAt: now - min * 60_000, lat, lng, status: "reported", priority: "high", firstResponseAt: undefined, ...over });
  const flood = [at(10, 12.97, 77.59), at(30, 12.975, 77.595), at(50, 12.98, 77.6), at(70, 12.972, 77.592)];
  const far = at(20, 13.3, 77.9);
  const clusters = detectClusters([...flood, far], now);
  assert.equal(clusters.length, 1);
  assert.equal(clusters[0].count, 4);
  assert.equal(detectClusters([flood[0], flood[1], far], now).length, 0, "two nearby reports are not an incident");
  assert.equal(detectClusters(flood.map((c) => ({ ...c, createdAt: now - 6 * 3600_000 })), now).length, 0, "old reports are outside the window");
  assert.equal(detectClusters(flood.map((c) => ({ ...c, status: "closed" as const })), now).length, 0, "closed cases do not count");

  // history concentrated in one cell at this time of day, plus an old isolated case elsewhere
  const hist = [...Array(8)].map((_, i) => at(60 * 24 * (i + 1) + 5, 12.9, 77.5)).concat([at(60 * 24 * 40, 13.1, 77.7)]);
  const hs = forecastHotspots(hist, now);
  assert.equal(hs[0].demand, 100);
  assert.ok(Math.abs(hs[0].lat - 12.9) < 0.02 && hs[0].cases === 8);
  assert.ok(hs[hs.length - 1].demand < 30, "old, isolated cases barely register");

  const orgs = SEED_ORGS.map((o) => ({ ...o }));
  const gaps = coverageGaps([{ lat: 20, lng: 80, demand: 90, cases: 3 }, { lat: 12.9345, lng: 77.6101, demand: 90, cases: 3 }], orgs);
  assert.equal(gaps.length, 1, "only the remote hotspot lacks nearby coverage");
  assert.ok(gaps[0].nearestNgoKm! > 100);

  const trend = dailyTrend([at(30, 12.9, 77.5, { firstResponseAt: now - 20 * 60_000 })], now, 3);
  assert.equal(trend.length, 3);
  assert.equal(trend[2].count, 1);
  assert.equal(Math.round(trend[2].avgResponseMin!), 10);
  assert.equal(trend[0].avgResponseMin, null);
});

test("email HTML escapes dynamic text", () => {
  const html = mailHtml("<b>Hi</b>", ["<img src=x onerror=alert(1)>"], { label: "Go", url: 'https://x.example/?a="b"' });
  assert.ok(!html.includes("<img src=x"));
  assert.ok(!html.includes("<b>Hi</b>"));
  assert.ok(html.includes("&lt;img"));
  assert.ok(html.includes("&quot;"));
});

test("service radius: nobody is dispatched a case hundreds of km away; it goes to the authorities", () => {
  const meerut = { lat: 28.97, lng: 77.72, species: "dog", declinedBy: [] as string[], priority: "high" as const };
  assert.equal(rankResponders(meerut, SEED_ORGS).length, 0, "every sample NGO is ~1,700 km away");
  assert.ok(rankResponders(meerut, SEED_ORGS, [], {}, 5000).length > 0, "the cap is a parameter, not a hard-coded wall");
  const now = Date.now();
  const r = submitCase(buildSeed(now), { ...base, lat: 28.97, lng: 77.72, description: "Dog found bleeding near the road" }, now);
  const c = r.state.cases.find((x) => x.id === r.caseId)!;
  assert.equal(c.escalatedToAuthority, true);
  assert.equal(c.orgId, undefined);
  assert.ok(c.timeline.some((t) => /within 60 km/.test(t.text)));
  assert.ok(r.state.notifications.some((n) => n.to === "admin" && n.caseId === r.caseId), "admins are alerted");
});
