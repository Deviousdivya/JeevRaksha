import { explainMatch, nearestShelter, nearestVet, rankResponders } from "./assign.ts";
import { haversineKm } from "./geo.ts";
import { screenReport } from "./fraud.ts";
import { priorityFromScore, triage } from "./triage.ts";
import type {
  AiAssessment,
  LiveFix,
  Org,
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
  if (base.escalatedToAuthority) next = broadcastToVolunteers(next, id, BROADCAST_TIERS[0], "No verified NGO covers this area", now);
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
  n = audit(n, actor, "case.escalate_authority", c.id, now);
  // The ladder never stops at "no NGO": nearby community volunteers are alerted in parallel.
  return broadcastToVolunteers(n, c.id, BROADCAST_TIERS[0], "No NGO accepted in time", now);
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
  const okText = org.kind === "volunteer" ? "You are now a verified volunteer: you can help with more kinds of cases." : "Your organisation has been approved. You can now receive cases.";
  n = notify(n, `org:${orgId}`, "", verified ? okText : "Your verification was revoked.", now);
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
  radiusKm?: number;
  hasVehicle?: boolean;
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
    if (c.volunteer?.status === "claimed" && c.status !== "closed" && now - c.volunteer.claimedAt > CLAIM_TIMEOUT_MS) {
      n = volunteerStep(n, c.id, c.volunteer.orgId, "release", "No progress after claiming", now, "system");
    }
    if (c.escalatedToAuthority && !c.accepted && !c.volunteer && !c.broadcast && c.status === "reported") {
      n = broadcastToVolunteers(n, c.id, BROADCAST_TIERS[0], "Case was waiting with the authorities", now);
    }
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
export function startTrip(s: AppState, caseId: string, actor: string, now: number, by: "ngo" | "volunteer" = "ngo"): AppState {
  const c = s.cases.find((x) => x.id === caseId);
  if (!c || c.trip?.active || c.status === "closed") return s;
  const ok = by === "ngo" ? c.accepted && (c.status === "assigned" || c.status === "rescue") : !!c.volunteer;
  if (!ok) return s;
  const first = !c.trip;
  let n = patchCase(s, caseId, (x) => ({
    ...x,
    trip: { phase: "en_route", startedAt: now, trail: [], by, ...x.trip, active: true },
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
  if (!c || !c.trip?.active || c.status === "closed") return s;
  if (c.trip.by !== "volunteer" && c.status !== "assigned" && c.status !== "rescue") return s;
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
  if (!c || !c.trip || c.trip.reachedAnimalAt || c.status === "closed") return s;
  if (c.trip.by !== "volunteer" && c.status !== "assigned" && c.status !== "rescue") return s;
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

// ------------------------------------------------------------------ community volunteers (the backup when no NGO responds)

/** Radius tiers (km) for opening a case to volunteers; the reporter or an admin can widen to the next tier. */
export const BROADCAST_TIERS = [10, 25, 40];
export const MAX_ACTIVE_CLAIMS = 2;
/** A claim with no "on my way" within this time is released and re-broadcast, so a ghost claim never blocks help. */
export const CLAIM_TIMEOUT_MS = 15 * 60_000;

const HAZARD_SPECIES = ["snake", "wildlife", "monkey", "buffalo", "cow", "horse"];
const HAZARD_TEXT = /rabi|aggressive|biting|bite|venom|poison|electr|snake/i;

/**
 * Safety gate. Anyone can volunteer, but unverified volunteers are only offered cases a layperson can safely
 * attend: small domestic animals and birds, nothing venomous, large, wild or aggressive. Verified volunteers
 * (approved by an administrator) get the wider set.
 */
export function volunteerAllowed(c: Pick<Case, "species" | "description">, v: Org): boolean {
  if (v.kind !== "volunteer" || !v.available) return false;
  const sp = c.species.toLowerCase();
  const hazardous = HAZARD_SPECIES.includes(sp) || HAZARD_TEXT.test(c.description);
  if (hazardous && !v.verified) return false;
  return v.species.includes("all") || v.species.includes(sp) || (sp === "other" && v.species.length > 0);
}

export function eligibleVolunteers(c: Case, orgs: Org[], radiusKm: number, exclude: string[] = []): { org: Org; km: number }[] {
  return orgs
    .filter((o) => o.kind === "volunteer" && !exclude.includes(o.id) && volunteerAllowed(c, o))
    .map((org) => ({ org, km: haversineKm(c.lat, c.lng, org.lat, org.lng) }))
    .filter((v) => v.km <= Math.min(radiusKm, v.org.radiusKm ?? 15))
    .sort((a, b) => a.km - b.km);
}

const firstName = (n: string) => n.trim().split(/\s+/)[0] || "A volunteer";

/** Alert nearby community volunteers. Idempotent: only newly in-range volunteers are alerted when the radius widens. */
export function broadcastToVolunteers(s: AppState, caseId: string, radiusKm: number, reason: string, now: number, actor = "system"): AppState {
  const c = s.cases.find((x) => x.id === caseId);
  if (!c || c.status === "closed" || c.accepted) return s;
  if (c.volunteer && c.volunteer.status !== "helped") return s;
  const prev = c.broadcast;
  const list = eligibleVolunteers(c, s.orgs, radiusKm, prev?.excluded ?? []);
  const already = new Set(prev?.notified ?? []);
  const fresh = list.filter((v) => !already.has(v.org.id));
  const widened = !prev || radiusKm > prev.radiusKm;
  if (!widened && fresh.length === 0) return s;
  const radius = Math.max(prev?.radiusKm ?? 0, radiusKm);
  let n = patchCase(s, caseId, (x) => ({
    ...x,
    broadcast: { at: now, radiusKm: radius, notified: [...(prev?.notified ?? []), ...fresh.map((v) => v.org.id)], excluded: prev?.excluded ?? [], reason },
    timeline: [
      ...x.timeline,
      {
        at: now,
        status: "escalated",
        text: fresh.length ? `Opened to community volunteers within ${radius} km - ${fresh.length} nearby volunteer${fresh.length === 1 ? "" : "s"} alerted` : `Opened to community volunteers within ${radius} km - none in range yet`,
        by: actor,
      },
    ],
  }));
  for (const v of fresh) {
    n = notify(n, `org:${v.org.id}`, caseId, `A ${c.species} needs help ${v.km.toFixed(1)} km away. Can you check on it?`, now);
  }
  if (fresh.length === 0) n = notify(n, "admin", caseId, `No community volunteers within ${radius} km of ${caseId} (${c.species}) yet`, now);
  return audit(n, actor, "case.broadcast", `${caseId}: ${radius} km, ${fresh.length} alerted (${reason})`, now);
}

/** First volunteer to claim wins (rows are locked, so two claims cannot both succeed). */
export function claimCase(s: AppState, caseId: string, volId: string, now: number): AppState {
  const c = s.cases.find((x) => x.id === caseId);
  const v = s.orgs.find((o) => o.id === volId);
  if (!c || !v || v.kind !== "volunteer" || c.status === "closed" || c.accepted || !c.broadcast) return s;
  if (c.volunteer && c.volunteer.status !== "helped") return s;
  if (!eligibleVolunteers(c, s.orgs, c.broadcast.radiusKm, c.broadcast.excluded).some((x) => x.org.id === volId)) return s;
  if ((s.volunteerLoad?.[volId] ?? 0) >= MAX_ACTIVE_CLAIMS) return s;
  let n = patchCase(s, caseId, (x) => ({
    ...x,
    volunteer: { orgId: volId, name: v.name, claimedAt: now, updatedAt: now, status: "claimed" },
    timeline: [...x.timeline, { at: now, status: "note", text: `Community volunteer ${firstName(v.name)} is going to check on the animal`, by: firstName(v.name) }],
  }));
  n = notify(n, `citizen:${caseId}`, caseId, `${firstName(v.name)}, a community volunteer, is going to check on your animal.`, now);
  n = notify(n, "admin", caseId, `Volunteer ${v.name} claimed ${caseId}`, now);
  return audit(n, v.name, "volunteer.claim", caseId, now);
}

export type VolunteerStep = "en_route" | "on_scene" | "helped" | "release";

/** A volunteer reports progress on a case they claimed. */
export function volunteerStep(s: AppState, caseId: string, volId: string, step: VolunteerStep, note: string, now: number, actor?: string): AppState {
  const c = s.cases.find((x) => x.id === caseId);
  if (!c || c.status === "closed" || c.volunteer?.orgId !== volId) return s;
  const vol = c.volunteer;
  const first = firstName(vol.name);
  const name = actor ?? first;
  const text = note.replace(/\s+/g, " ").trim().slice(0, 300);

  if (step === "en_route") {
    if (vol.status !== "claimed") return s;
    let n = patchCase(s, caseId, (x) => ({ ...x, volunteer: { ...x.volunteer!, status: "en_route", updatedAt: now } }));
    n = startTrip(n, caseId, first, now, "volunteer");
    return notify(n, `citizen:${caseId}`, caseId, `${first} is on the way to the animal.`, now);
  }
  if (step === "on_scene") {
    if (vol.status !== "en_route" && vol.status !== "claimed") return s;
    let n = patchCase(s, caseId, (x) => ({ ...x, volunteer: { ...x.volunteer!, status: "on_scene", updatedAt: now } }));
    n = c.trip ? confirmReached(n, caseId, first, now) : n;
    return notify(n, `citizen:${caseId}`, caseId, `${first} is with the animal now.`, now);
  }
  if (step === "helped") {
    if (text.length < 3 || vol.status === "helped") return s;
    let n = patchCase(s, caseId, (x) => ({
      ...x,
      volunteer: { ...x.volunteer!, status: "helped", note: text, updatedAt: now },
      timeline: [...x.timeline, { at: now, status: "note", text: `${first} helped: ${text}`, by: first }],
    }));
    n = stopTrip(n, caseId);
    n = notify(n, `citizen:${caseId}`, caseId, `${first} reports: ${text}. Please confirm if the animal is safe now.`, now);
    n = notify(n, "admin", caseId, `Volunteer ${vol.name} helped on ${caseId}: ${text}`, now);
    return audit(n, vol.name, "volunteer.helped", `${caseId}: ${text}`, now);
  }
  // release: the volunteer cannot continue; reopen the case for others and never alert them again
  const prev = c.broadcast;
  let n = patchCase(s, caseId, (x) => ({
    ...x,
    volunteer: undefined,
    broadcast: prev ? { ...prev, excluded: [...new Set([...prev.excluded, volId])] } : prev,
    timeline: [...x.timeline, { at: now, status: "escalated", text: `${first} could not continue${text ? ` (${text})` : ""} - reopened for other volunteers`, by: name }],
  }));
  n = stopTrip(n, caseId);
  n = notify(n, `citizen:${caseId}`, caseId, "The volunteer could not continue. We are alerting other volunteers.", now);
  n = audit(n, name, "volunteer.release", caseId, now);
  return broadcastToVolunteers(n, caseId, prev?.radiusKm ?? BROADCAST_TIERS[0], "Previous volunteer released the case", now);
}

/** The reporter asks for more help: widen the volunteer search to the next tier and alert the administrators. */
export function reporterEscalate(s: AppState, caseId: string, now: number): AppState {
  const c = s.cases.find((x) => x.id === caseId);
  if (!c || c.status === "closed" || c.accepted) return s;
  if (c.volunteer && c.volunteer.status !== "helped") return s;
  if (c.nudgedAt && now - c.nudgedAt < 3 * 60_000) return s;
  const cur = c.broadcast?.radiusKm ?? 0;
  const next = BROADCAST_TIERS.find((t) => t > cur) ?? BROADCAST_TIERS[BROADCAST_TIERS.length - 1];
  let n = patchCase(s, caseId, (x) => ({ ...x, nudgedAt: now }));
  n = notify(n, "admin", caseId, `Reporter is asking for more help on ${caseId} (${c.species}, ${c.priority})`, now);
  n = broadcastToVolunteers(n, caseId, next, "Reporter asked for more help", now, "reporter");
  return audit(n, "reporter", "case.nudge", `${caseId} -> ${next} km`, now);
}

/** The reporter says the animal is safe, moved or it was a false alarm. Only while no NGO is working the case. */
export function reporterResolve(s: AppState, caseId: string, reason: "safe" | "moved" | "false_alarm", now: number): AppState {
  const c = s.cases.find((x) => x.id === caseId);
  if (!c || c.status === "closed" || c.accepted) return s;
  const label = { safe: "the animal is safe now", moved: "the animal moved on and no longer needs help", false_alarm: "it was a false alarm" }[reason];
  let n = patchCase(s, caseId, (x) => ({
    ...x,
    status: "closed",
    closedAt: now,
    live: undefined,
    trip: x.trip ? { ...x.trip, active: false } : x.trip,
    timeline: [...x.timeline, { at: now, status: "closed", text: `Reporter confirmed ${label}`, by: "reporter" }],
  }));
  if (c.volunteer) n = notify(n, `org:${c.volunteer.orgId}`, caseId, `Case ${caseId} is resolved. Thank you for helping.`, now);
  n = notify(n, "admin", caseId, `Case ${caseId} closed by the reporter (${reason})`, now);
  return audit(n, "reporter", "case.resolve", `${caseId}: ${reason}`, now);
}

/** An administrator closes a case (duplicate, false report, resolved off-platform). */
export function adminCloseCase(s: AppState, caseId: string, note: string, actor: string, now: number): AppState {
  const c = s.cases.find((x) => x.id === caseId);
  if (!c || c.status === "closed") return s;
  const text = note.replace(/\s+/g, " ").trim().slice(0, 300);
  let n = patchCase(s, caseId, (x) => ({
    ...x,
    status: "closed",
    closedAt: now,
    live: undefined,
    trip: x.trip ? { ...x.trip, active: false } : x.trip,
    timeline: [...x.timeline, { at: now, status: "closed", text: `Closed by administrator: ${text}`, by: actor }],
  }));
  n = notify(n, `citizen:${caseId}`, caseId, `Your case was closed: ${text}`, now);
  return audit(n, actor, "case.admin_close", `${caseId}: ${text}`, now);
}

/**
 * A new volunteer just joined (or one came back online): offer them every waiting case in their range.
 * Idempotent, because only newly in-range volunteers are ever alerted.
 */
export function rebroadcastWaiting(s: AppState, now: number): AppState {
  let n = s;
  for (const c of s.cases) {
    if (c.status !== "reported" || c.accepted || !c.escalatedToAuthority || (c.volunteer && c.volunteer.status !== "helped")) continue;
    n = broadcastToVolunteers(n, c.id, c.broadcast?.radiusKm ?? BROADCAST_TIERS[0], c.broadcast ? "New volunteers in range" : "Case was waiting with the authorities", now);
  }
  return n;
}
