import { explainMatch, nearestShelter, nearestVet, rankResponders } from "./assign.ts";
import { haversineKm } from "./geo.ts";
import { screenReport } from "./fraud.ts";
import { priorityFromScore, triage } from "./triage.ts";
import type {
  AiAssessment,
  LiveFix,
  AppState,
  AuditEntry,
  Case,
  CaseStatus,
  IncidentType,
  Notification,
  Outcome,
  Treatment,
} from "./types.ts";

export const MAX_NGO_ESCALATIONS = 2;

let counter = 0;
export function uid(prefix: string): string {
  counter += 1;
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 5)}`;
}

function shortId(len: number): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < len; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function notify(s: AppState, to: string, caseId: string, text: string, at: number): AppState {
  const n: Notification = { id: uid("n"), at, to, caseId, text, read: false };
  return { ...s, notifications: [n, ...s.notifications].slice(0, 300) };
}

function audit(s: AppState, actor: string, action: string, detail: string, at: number): AppState {
  const a: AuditEntry = { id: uid("a"), at, actor, action, detail };
  return { ...s, audit: [a, ...s.audit].slice(0, 500) };
}

function patchCase(s: AppState, id: string, fn: (c: Case) => Case): AppState {
  return { ...s, cases: s.cases.map((c) => (c.id === id ? fn(c) : c)) };
}

export interface NewCaseInput {
  species: string;
  type: IncidentType;
  description: string;
  photo?: string;
  lat: number;
  lng: number;
  landmark: string;
  reporterName: string;
  reporterContact: string;
  reporterEmail?: string;
  /** sha-256 of the reporter's private key */
  reporterKeyHash?: string;
}

export function submitCase(s: AppState, input: NewCaseInput, now: number): { state: AppState; caseId: string } {
  const t = triage(input);
  const screen = screenReport(
    { ...input, hasPhoto: !!input.photo },
    s.cases,
    now,
  );
  const id = `JR-${shortId(6)}`;
  const base: Case = {
    id,
    animalId: `AN-${new Date(now).getFullYear()}-${shortId(5)}`,
    species: input.species,
    type: input.type,
    description: input.description.trim(),
    photo: input.photo,
    lat: input.lat,
    lng: input.lng,
    landmark: input.landmark.trim(),
    reporterName: input.reporterName.trim() || "Anonymous",
    reporterContact: input.reporterContact.trim(),
    reporterEmail: input.reporterEmail?.trim() || undefined,
    reporterKeyHash: input.reporterKeyHash,
    messages: [],
    createdAt: now,
    priority: t.priority,
    score: t.score,
    reasons: t.reasons,
    advice: t.advice,
    status: "reported",
    accepted: false,
    declinedBy: [],
    offeredAt: now,
    escalations: 0,
    escalatedToAuthority: false,
    flags: screen.flags,
    timeline: [{ at: now, status: "reported", text: `Reported - triaged as ${t.priority.toUpperCase()} (score ${t.score})`, by: "citizen" }],
    treatments: [],
  };

  const ranked = rankResponders(base, s.orgs, [], s.load);
  let next: AppState = { ...s };
  if (ranked.length) {
    base.orgId = ranked[0].org.id;
    base.timeline.push({
      at: now,
      status: "note",
      text: `Matched to ${ranked[0].org.name} (${explainMatch(ranked[0], input.species)})`,
      by: "system",
    });
    next = { ...next, cases: [base, ...next.cases] };
    next = notify(next, `org:${ranked[0].org.id}`, id, `New ${t.priority.toUpperCase()} case ${ranked[0].distanceKm.toFixed(1)} km away - respond within ${t.slaMinutes} min`, now);
  } else {
    base.escalatedToAuthority = true;
    base.timeline.push({ at: now, status: "escalated", text: "No verified responder covers this area yet (within 60 km) - sent to the authorities for urgent attention", by: "system" });
    next = { ...next, cases: [base, ...next.cases] };
  }
  next = notify(next, `citizen:${id}`, id, "Your report was received and sent to the nearest verified rescuer.", now);
  if (t.priority === "critical" || screen.flags.length || base.escalatedToAuthority) {
    next = notify(
      next,
      "admin",
      id,
      `${t.priority.toUpperCase()} case ${id}${screen.flags.length ? " - flagged: " + screen.flags[0] : ""}`,
      now,
    );
  }
  next = audit(next, "citizen", "case.create", `${id} (${input.type}, ${input.species})`, now);
  return { state: next, caseId: id };
}

export function acceptCase(s: AppState, caseId: string, orgId: string, now: number): AppState {
  const c = s.cases.find((x) => x.id === caseId);
  const org = s.orgs.find((o) => o.id === orgId);
  if (!c || !org || c.orgId !== orgId || c.accepted || c.status !== "reported") return s;
  let n = patchCase(s, caseId, (x) => ({
    ...x,
    accepted: true,
    status: "assigned",
    firstResponseAt: now,
    timeline: [...x.timeline, { at: now, status: "assigned", text: `${org.name} accepted the case`, by: org.name }],
  }));
  n = notify(n, `citizen:${caseId}`, caseId, `${org.name} has accepted your case and is preparing to respond.`, now);
  return audit(n, org.name, "case.accept", caseId, now);
}

function reoffer(s: AppState, c: Case, now: number, reason: string, actor: string): AppState {
  const ranked = rankResponders(c, s.orgs, c.orgId ? [c.orgId] : [], s.load);
  if (ranked.length && c.escalations < MAX_NGO_ESCALATIONS) {
    const next = ranked[0];
    let n = patchCase(s, c.id, (x) => ({
      ...x,
      orgId: next.org.id,
      offeredAt: now,
      escalations: x.escalations + 1,
      timeline: [
        ...x.timeline,
        { at: now, status: "escalated", text: `${reason} - re-offered to ${next.org.name} (${next.distanceKm.toFixed(1)} km)`, by: actor },
      ],
    }));
    n = notify(n, `org:${next.org.id}`, c.id, `Escalated ${c.priority.toUpperCase()} case ${next.distanceKm.toFixed(1)} km away - please respond`, now);
    return audit(n, actor, "case.reoffer", `${c.id} -> ${next.org.name}`, now);
  }
  let n = patchCase(s, c.id, (x) => ({
    ...x,
    orgId: undefined,
    escalatedToAuthority: true,
    escalations: x.escalations + 1,
    timeline: [...x.timeline, { at: now, status: "escalated", text: `${reason} - escalated to government/authority`, by: actor }],
  }));
  n = notify(n, "admin", c.id, `Case ${c.id} (${c.priority}) escalated to authority - no NGO accepted`, now);
  n = notify(n, `citizen:${c.id}`, c.id, "Your case has been escalated to the authorities for urgent attention.", now);
  return audit(n, actor, "case.escalate_authority", c.id, now);
}

export function declineCase(s: AppState, caseId: string, orgId: string, now: number): AppState {
  const c = s.cases.find((x) => x.id === caseId);
  const org = s.orgs.find((o) => o.id === orgId);
  if (!c || !org || c.orgId !== orgId || c.accepted || c.status !== "reported") return s;
  const updated: Case = {
    ...c,
    declinedBy: [...c.declinedBy, orgId],
    timeline: [...c.timeline, { at: now, status: "declined", text: `${org.name} declined`, by: org.name }],
  };
  const n = patchCase(s, caseId, () => updated);
  return reoffer(n, updated, now, `${org.name} declined`, "system");
}

export function assignResources(s: AppState, caseId: string, rescuer: string, vehicle: string, actor: string, now: number): AppState {
  const c = s.cases.find((x) => x.id === caseId);
  if (!c || !c.accepted || c.status === "closed") return s;
  let n = patchCase(s, caseId, (x) => ({
    ...x,
    rescuer,
    vehicle,
    timeline: [...x.timeline, { at: now, status: "note", text: `Assigned ${rescuer}${vehicle ? " with " + vehicle : ""}`, by: actor }],
  }));
  n = notify(n, `citizen:${caseId}`, caseId, `Rescuer ${rescuer} has been assigned.`, now);
  return audit(n, actor, "case.assign", `${caseId}: ${rescuer}/${vehicle}`, now);
}

const NEXT: Partial<Record<CaseStatus, CaseStatus>> = {
  assigned: "rescue",
  rescue: "treatment",
  treatment: "recovery",
  recovery: "shelter",
  shelter: "closed",
};

export function canAdvance(c: Case): { ok: boolean; reason?: string; next?: CaseStatus } {
  const next = NEXT[c.status];
  if (!next) return { ok: false, reason: "Case is not at an advanceable stage" };
  if (c.status === "assigned" && !c.rescuer) return { ok: false, reason: "Assign a rescuer first" };
  if (c.status === "treatment" && c.treatments.length === 0) return { ok: false, reason: "Vet must record a diagnosis first" };
  return { ok: true, next };
}

export function advanceCase(
  s: AppState,
  caseId: string,
  actor: string,
  now: number,
  outcome?: Outcome,
): AppState {
  const c = s.cases.find((x) => x.id === caseId);
  if (!c) return s;
  const chk = canAdvance(c);
  if (!chk.ok || !chk.next) return s;
  const next = chk.next;
  if (c.status === "recovery" && !outcome) return s;

  let vetId = c.vetId;
  let extra = "";
  if (next === "treatment") {
    const vet = nearestVet(c, s.orgs);
    if (vet) {
      vetId = vet.id;
      extra = ` - referred to ${vet.name}`;
    } else {
      extra = " - no vet available, awaiting referral";
    }
  }
  if (next === "shelter") {
    const sh = nearestShelter(c, s.orgs);
    extra = outcome === "shelter" ? (sh ? ` - placed at ${sh.name}` : " - placed in shelter") : " - released back to habitat";
  }
  const labels: Record<CaseStatus, string> = {
    reported: "Reported",
    assigned: "Assigned",
    rescue: "Rescue in progress",
    treatment: "Veterinary treatment",
    recovery: "Recovery",
    shelter: outcome === "release" ? "Released" : "Sheltered",
    closed: "Closed",
  };
  let n = patchCase(s, caseId, (x) => ({
    ...x,
    status: next,
    live: undefined,
    trip: x.trip ? { ...x.trip, active: false } : x.trip,
    vetId,
    outcome: next === "shelter" ? outcome : x.outcome,
    closedAt: next === "closed" ? now : x.closedAt,
    timeline: [...x.timeline, { at: now, status: next, text: labels[next] + extra, by: actor }],
  }));
  n = notify(n, `citizen:${caseId}`, caseId, `Update: ${labels[next]}${extra}`, now);
  if (vetId && next === "treatment") {
    n = notify(n, `org:${vetId}`, caseId, `New referral ${caseId} (${c.species}) for treatment`, now);
  }
  if (next === "closed") n = notify(n, "admin", caseId, `Case ${caseId} closed`, now);
  return audit(n, actor, "case.advance", `${caseId} -> ${next}`, now);
}

export function addTreatment(
  s: AppState,
  caseId: string,
  vetId: string,
  t: Omit<Treatment, "at" | "vetId">,
  now: number,
): AppState {
  const c = s.cases.find((x) => x.id === caseId);
  const vet = s.orgs.find((o) => o.id === vetId);
  if (!c || !vet || c.vetId !== vetId) return s;
  let n = patchCase(s, caseId, (x) => ({
    ...x,
    treatments: [...x.treatments, { ...t, at: now, vetId }],
    timeline: [...x.timeline, { at: now, status: "note", text: `Vet note: ${t.diagnosis} (${t.recovery})`, by: vet.name }],
  }));
  n = notify(n, `citizen:${caseId}`, caseId, `Vet update: animal is ${t.recovery}.`, now);
  return audit(n, vet.name, "treatment.add", caseId, now);
}

export function setOrgVerified(s: AppState, orgId: string, verified: boolean, actor: string, now: number, note = ""): AppState {
  const org = s.orgs.find((o) => o.id === orgId);
  if (!org) return s;
  let n: AppState = { ...s, orgs: s.orgs.map((o) => (o.id === orgId ? { ...o, verified, rejected: false, reviewNote: note || o.reviewNote } : o)) };
  n = notify(n, `org:${orgId}`, "", verified ? "Your organisation has been approved. You can now receive cases." : "Your verification was revoked.", now);
  return audit(n, actor, verified ? "org.approve" : "org.revoke", org.name, now);
}

export function rejectOrg(s: AppState, orgId: string, note: string, actor: string, now: number): AppState {
  const org = s.orgs.find((o) => o.id === orgId);
  if (!org) return s;
  let n: AppState = { ...s, orgs: s.orgs.map((o) => (o.id === orgId ? { ...o, verified: false, rejected: true, reviewNote: note } : o)) };
  n = notify(n, `org:${orgId}`, "", `Your application was not approved${note ? ": " + note : "."}`, now);
  return audit(n, actor, "org.reject", `${org.name}${note ? " - " + note : ""}`, now);
}

export interface OrgProfileUpdate {
  rescuers?: string[];
  vehicles?: string[];
  species?: string[];
  phone?: string;
  address?: string;
}

export function updateOrgProfile(s: AppState, orgId: string, p: OrgProfileUpdate, actor: string, now: number): AppState {
  const org = s.orgs.find((o) => o.id === orgId);
  if (!org) return s;
  const n: AppState = { ...s, orgs: s.orgs.map((o) => (o.id === orgId ? { ...o, ...p } : o)) };
  return audit(n, actor, "org.profile", org.name, now);
}

export function setOrgAvailable(s: AppState, orgId: string, available: boolean, now: number): AppState {
  const org = s.orgs.find((o) => o.id === orgId);
  if (!org) return s;
  const n: AppState = { ...s, orgs: s.orgs.map((o) => (o.id === orgId ? { ...o, available } : o)) };
  return audit(n, org.name, "org.availability", String(available), now);
}

/** Escalate every case whose current NGO offer has outlived its priority SLA. */
export function runEscalation(s: AppState, now: number, slaFor: (c: Case) => number): AppState {
  let n = s;
  for (const c of s.cases) {
    if (c.status !== "reported" || c.accepted || c.escalatedToAuthority) continue;
    if (now - c.offeredAt < slaFor(c) * 60_000) continue;
    const fresh = n.cases.find((x) => x.id === c.id);
    if (fresh) n = reoffer(n, fresh, now, `No response within SLA (${slaFor(c)} min)`, "system");
  }
  return n;
}

export function markRead(s: AppState, to: string): AppState {
  return { ...s, notifications: s.notifications.map((x) => (x.to === to ? { ...x, read: true } : x)) };
}

export function computeStats(s: AppState) {
  const cases = s.cases;
  const byStatus: Record<string, number> = {};
  const byType: Record<string, number> = {};
  const bySpecies: Record<string, number> = {};
  const byPriority: Record<string, number> = {};
  for (const c of cases) {
    byStatus[c.status] = (byStatus[c.status] ?? 0) + 1;
    byType[c.type] = (byType[c.type] ?? 0) + 1;
    bySpecies[c.species] = (bySpecies[c.species] ?? 0) + 1;
    byPriority[c.priority] = (byPriority[c.priority] ?? 0) + 1;
  }
  const responded = cases.filter((c) => c.firstResponseAt);
  const avgResponseMin = responded.length
    ? responded.reduce((a, c) => a + (c.firstResponseAt! - c.createdAt), 0) / responded.length / 60000
    : 0;

  const ngoPerf = s.orgs
    .filter((o) => o.kind === "ngo")
    .map((o) => {
      const handled = cases.filter((c) => c.timeline.some((t) => t.by === o.name && t.status === "assigned"));
      const times = handled.map((c) => (c.firstResponseAt! - c.createdAt) / 60000).filter((x) => x >= 0);
      return {
        org: o,
        handled: handled.length,
        closed: handled.filter((c) => c.status === "closed").length,
        avgMin: times.length ? times.reduce((a, b) => a + b, 0) / times.length : 0,
      };
    })
    .sort((a, b) => b.handled - a.handled);

  return {
    total: cases.length,
    active: cases.filter((c) => c.status !== "closed").length,
    closed: cases.filter((c) => c.status === "closed").length,
    critical: cases.filter((c) => c.priority === "critical" && c.status !== "closed").length,
    escalated: cases.filter((c) => c.escalatedToAuthority || c.escalations > 0).length,
    flagged: cases.filter((c) => c.flags.length > 0).length,
    avgResponseMin,
    byStatus,
    byType,
    bySpecies,
    byPriority,
    ngoPerf,
  };
}

// ------------------------------------------------------------------ masked messaging

export const MAX_MESSAGE_LEN = 500;
const MAX_MESSAGES = 200;

/**
 * Add a message to a case thread. The reporter and responders talk through the platform, so neither side
 * has to hand out a phone number to coordinate (exact gate, directions, "the dog moved to the park").
 */
export function addMessage(s: AppState, caseId: string, from: "reporter" | "responder", text: string, by: string, now: number): AppState {
  const c = s.cases.find((x) => x.id === caseId);
  const body = text.replace(/\s+/g, " ").trim().slice(0, MAX_MESSAGE_LEN);
  if (!c || !body || c.status === "closed") return s;
  const msg = { id: uid("m"), at: now, from, by, text: body };
  let n = patchCase(s, caseId, (x) => ({ ...x, messages: [...(x.messages ?? []), msg].slice(-MAX_MESSAGES) }));
  if (from === "reporter") {
    if (c.orgId) n = notify(n, `org:${c.orgId}`, caseId, `New message from the reporter on ${caseId}`, now);
    if (c.vetId && c.status === "treatment") n = notify(n, `org:${c.vetId}`, caseId, `New message from the reporter on ${caseId}`, now);
  } else {
    n = notify(n, `citizen:${caseId}`, caseId, `${by} sent you a message`, now);
  }
  return n;
}

// ------------------------------------------------------------------ AI second opinion

/**
 * Fold a vision/LLM assessment into an already-accepted case. The report is never held back for AI: it is
 * dispatched immediately on rule-based triage, then refined here. The AI can only RAISE urgency, so a
 * prompt-injected or wrong low score can never delay help.
 */
export function applyAiAssessment(s: AppState, caseId: string, ai: AiAssessment, advice: string[], now: number): AppState {
  const c = s.cases.find((x) => x.id === caseId);
  if (!c || c.status === "closed" || c.ai) return s;
  const severity = Math.max(0, Math.min(100, Math.round(ai.severity)));
  const score = Math.max(c.score, severity);
  const priority = priorityFromScore(score);
  const raised = priority !== c.priority && score > c.score;
  const flags = [...c.flags];
  if (!ai.looksReal) flags.push("AI review: this does not look like a genuine animal incident");
  if (!ai.speciesMatches && ai.speciesSeen) flags.push(`AI review: photo appears to show ${ai.speciesSeen}, reported as ${c.species}`);
  const reasons = [...c.reasons, `AI vision review: ${ai.summary.slice(0, 220)}`];
  if (ai.injuries.length) reasons.push(`Visible injuries: ${ai.injuries.slice(0, 4).join(", ")}`);
  const mergedAdvice = [...c.advice, ...advice.filter((a) => !c.advice.includes(a))].slice(0, 7);
  let n = patchCase(s, caseId, (x) => ({
    ...x,
    ai,
    score,
    priority,
    reasons,
    advice: mergedAdvice,
    flags,
    timeline: [
      ...x.timeline,
      { at: now, status: "note", text: `AI vision review: severity ${severity}/100 (${Math.round(ai.confidence * 100)}% confidence)${raised ? `, priority raised to ${priority.toUpperCase()}` : ""}`, by: "AI" },
    ],
  }));
  if (raised) {
    if (c.orgId && !c.accepted) n = notify(n, `org:${c.orgId}`, caseId, `Priority raised to ${priority.toUpperCase()} after AI review - ${caseId}`, now);
    if (priority === "critical") n = notify(n, "admin", caseId, `Case ${caseId} raised to CRITICAL after AI review`, now);
  }
  return audit(n, "AI", "case.ai_review", `${caseId}: severity ${severity}`, now);
}

// ------------------------------------------------------------------ privacy

/** Reporter-requested erasure: removes every personal field from the case while keeping the rescue record. */
export function eraseReporterData(s: AppState, caseId: string, now: number): AppState {
  const c = s.cases.find((x) => x.id === caseId);
  if (!c) return s;
  const n = patchCase(s, caseId, (x) => ({
    ...x,
    reporterName: "",
    reporterContact: "",
    reporterEmail: undefined,
    reporterKeyHash: undefined,
    messages: [],
    photo: undefined,
    timeline: [...x.timeline, { at: now, status: "note", text: "Reporter personal data erased at their request", by: "reporter" }],
  }));
  return audit(n, "reporter", "privacy.erase", caseId, now);
}

// ------------------------------------------------------------------ live rescue tracking

/** Within this distance of the reported spot the rescuer is considered to have arrived. */
export const ARRIVE_RADIUS_M = 80;
const MAX_TRAIL = 120;

/** The rescuer starts (or resumes) sharing their live location for a case. */
export function startTrip(s: AppState, caseId: string, actor: string, now: number): AppState {
  const c = s.cases.find((x) => x.id === caseId);
  if (!c || !c.accepted || (c.status !== "assigned" && c.status !== "rescue") || c.trip?.active) return s;
  const first = !c.trip;
  let n = patchCase(s, caseId, (x) => ({
    ...x,
    trip: { phase: "en_route", startedAt: now, trail: [], ...x.trip, active: true },
    timeline: first ? [...x.timeline, { at: now, status: "note", text: `${actor} started the trip to the animal`, by: actor }] : x.timeline,
  }));
  if (first) n = notify(n, `citizen:${caseId}`, caseId, `${actor} is on the way to the animal.`, now);
  return first ? audit(n, actor, "trip.start", caseId, now) : n;
}

/**
 * Record a GPS fix from the rescuer's device. Keeps the latest position and a thinned breadcrumb trail, and
 * detects arrival automatically (GPS within range of the animal) so the reporter learns the moment help is there.
 */
export function recordLocation(s: AppState, caseId: string, raw: LiveFix, now: number): AppState {
  const c = s.cases.find((x) => x.id === caseId);
  if (!c || !c.trip?.active || (c.status !== "assigned" && c.status !== "rescue")) return s;
  if (!Number.isFinite(raw.lat) || !Number.isFinite(raw.lng) || Math.abs(raw.lat) > 90 || Math.abs(raw.lng) > 180) return s;
  const fix: LiveFix = {
    lat: raw.lat,
    lng: raw.lng,
    acc: Math.max(0, Math.min(5000, Number.isFinite(raw.acc) ? raw.acc : 100)),
    at: now,
    speed: Number.isFinite(raw.speed) ? Math.max(0, Math.min(80, raw.speed as number)) : undefined,
    heading: Number.isFinite(raw.heading) ? (((raw.heading as number) % 360) + 360) % 360 : undefined,
  };
  const trip = c.trip;
  const last = trip.trail[trip.trail.length - 1];
  const movedM = last ? haversineKm(last[0], last[1], fix.lat, fix.lng) * 1000 : Infinity;
  const trail: [number, number, number][] =
    movedM >= 10 || !last || now - last[2] >= 20_000 ? [...trip.trail, [fix.lat, fix.lng, now] as [number, number, number]].slice(-MAX_TRAIL) : trip.trail;

  const distM = haversineKm(fix.lat, fix.lng, c.lat, c.lng) * 1000;
  // A poor fix must not trigger a false arrival: require the position to be inside range once its own error is accounted for.
  const arrived = !trip.arrivedAt && fix.acc <= 150 && distM <= Math.max(ARRIVE_RADIUS_M, Math.min(fix.acc, 150));
  let n = patchCase(s, caseId, (x) => ({
    ...x,
    live: fix,
    trip: {
      ...trip,
      trail,
      ...(arrived ? { phase: "on_scene" as const, arrivedAt: now } : {}),
    },
    timeline: arrived ? [...x.timeline, { at: now, status: "note", text: "Rescuer has arrived at the location (GPS)", by: "system" }] : x.timeline,
  }));
  if (arrived) {
    n = notify(n, `citizen:${caseId}`, caseId, "The rescuer has arrived at the location.", now);
    n = audit(n, "system", "trip.arrived", `${caseId} (${Math.round(distM)} m)`, now);
  }
  return n;
}

/** The rescuer confirms they are physically with the animal. */
export function confirmReached(s: AppState, caseId: string, actor: string, now: number): AppState {
  const c = s.cases.find((x) => x.id === caseId);
  if (!c || !c.trip || c.trip.reachedAnimalAt || (c.status !== "assigned" && c.status !== "rescue")) return s;
  let n = patchCase(s, caseId, (x) => ({
    ...x,
    trip: { ...x.trip!, phase: "on_scene", arrivedAt: x.trip!.arrivedAt ?? now, reachedAnimalAt: now },
    timeline: [...x.timeline, { at: now, status: "note", text: `${actor} reached the animal`, by: actor }],
  }));
  n = notify(n, `citizen:${caseId}`, caseId, "The rescuer is with the animal now.", now);
  return audit(n, actor, "trip.reached", caseId, now);
}

/** The rescuer stops sharing location without ending the case (e.g. phone dying). */
export function stopTrip(s: AppState, caseId: string): AppState {
  const c = s.cases.find((x) => x.id === caseId);
  if (!c?.trip?.active) return s;
  return patchCase(s, caseId, (x) => ({ ...x, live: undefined, trip: { ...x.trip!, active: false } }));
}

/** The vet confirms the animal has arrived at the clinic. */
export function markReceived(s: AppState, caseId: string, vetId: string, now: number): AppState {
  const c = s.cases.find((x) => x.id === caseId);
  const vet = s.orgs.find((o) => o.id === vetId);
  if (!c || !vet || c.vetId !== vetId || c.status !== "treatment" || c.receivedAt) return s;
  let n = patchCase(s, caseId, (x) => ({
    ...x,
    receivedAt: now,
    timeline: [...x.timeline, { at: now, status: "note", text: `Animal received at ${vet.name}`, by: vet.name }],
  }));
  n = notify(n, `citizen:${caseId}`, caseId, `The animal has arrived at ${vet.name} and is being examined.`, now);
  return audit(n, vet.name, "case.received", caseId, now);
}
