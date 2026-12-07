import { eligibleVolunteers } from "./engine.ts";
import { SLA_MINUTES } from "./triage.ts";
import type { AppState, AuditEntry, Case, Notification, Org, Treatment } from "./types.ts";
import type { StaffSession } from "./session.ts";

/** What a member of the public (or anyone holding a case id) may see. No reporter identity, no internal flags. */
export interface PublicCase {
  id: string;
  animalId: string;
  species: string;
  type: Case["type"];
  description: string;
  photo?: string;
  lat: number;
  lng: number;
  landmark: string;
  createdAt: number;
  priority: Case["priority"];
  status: Case["status"];
  advice: string[];
  accepted: boolean;
  offeredAt: number;
  slaMinutes: number;
  escalatedToAuthority: boolean;
  outcome?: Case["outcome"];
  rescuer?: string;
  vehicle?: string;
  timeline: Case["timeline"];
  treatments: Treatment[];
  responder?: { name: string; lat: number; lng: number };
  vet?: { name: string };
  receivedAt?: number;
  escalations: number;
  /** the community volunteer helping (first name only) */
  volunteer?: { firstName: string; status: "claimed" | "en_route" | "on_scene" | "helped"; claimedAt: number; note?: string };
  /** the case has been opened to community volunteers */
  broadcast?: { radiusKm: number; notifiedCount: number; at: number };
  /** progress of the rescuer's journey (no coordinates) */
  trip?: { active: boolean; phase: "en_route" | "on_scene"; startedAt: number; arrivedAt?: number; reachedAnimalAt?: number };
  /** rescuer's live position while a trip is active. Rounded to ~100 m unless the reporter's private key was supplied. */
  live?: { lat: number; lng: number; at: number; speed?: number; heading?: number; exact: boolean };
  /** breadcrumb trail [lat, lng], exact viewers only */
  trail?: [number, number][];
}

const round = (n: number) => Math.round(n * 10000) / 10000;

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const r5 = (n: number) => Math.round(n * 1e5) / 1e5;
const LIVE_MAX_AGE_MS = 10 * 60_000;

/**
 * @param exact true when the viewer proved they are the reporter (private key): they get the rescuer's precise
 * live position and trail. Anyone else with only the case id sees progress and a position blurred to ~100 m.
 */
export function publicCase(c: Case, orgs: Org[], exact = false, now = Date.now()): PublicCase {
  const org = orgs.find((o) => o.id === c.orgId);
  const vet = orgs.find((o) => o.id === c.vetId);
  return {
    id: c.id,
    animalId: c.animalId,
    species: c.species,
    type: c.type,
    description: c.description,
    photo: c.photo,
    lat: round(c.lat),
    lng: round(c.lng),
    landmark: c.landmark,
    createdAt: c.createdAt,
    priority: c.priority,
    status: c.status,
    advice: c.advice,
    accepted: c.accepted,
    offeredAt: c.offeredAt,
    slaMinutes: SLA_MINUTES[c.priority],
    escalatedToAuthority: c.escalatedToAuthority,
    outcome: c.outcome,
    rescuer: c.rescuer?.split(" ")[0],
    vehicle: c.vehicle,
    timeline: c.timeline.map((t) => ({ ...t })),
    treatments: c.treatments,
    responder: org ? { name: org.name, lat: org.lat, lng: org.lng } : undefined,
    vet: vet ? { name: vet.name } : undefined,
    receivedAt: c.receivedAt,
    escalations: c.escalations,
    volunteer: c.volunteer ? { firstName: c.volunteer.name.trim().split(/\s+/)[0], status: c.volunteer.status, claimedAt: c.volunteer.claimedAt, note: c.volunteer.note } : undefined,
    broadcast: c.broadcast ? { radiusKm: c.broadcast.radiusKm, notifiedCount: c.broadcast.notified.length, at: c.broadcast.at } : undefined,
    trip: c.trip ? { active: c.trip.active, phase: c.trip.phase, startedAt: c.trip.startedAt, arrivedAt: c.trip.arrivedAt, reachedAnimalAt: c.trip.reachedAnimalAt } : undefined,
    live:
      c.trip?.active && c.live && now - c.live.at < LIVE_MAX_AGE_MS
        ? { lat: exact ? r5(c.live.lat) : r3(c.live.lat), lng: exact ? r5(c.live.lng) : r3(c.live.lng), at: c.live.at, speed: c.live.speed, heading: c.live.heading, exact }
        : undefined,
    trail: exact && c.trip?.active ? c.trip.trail.slice(-60).map((p) => [r5(p[0]), r5(p[1])] as [number, number]) : undefined,
  };
}

/** Coarse public map: no text, coordinates rounded to ~100 m. */
export function publicOverview(
  cases: Case[],
  orgs: Org[],
  /** database-computed counters; when given they replace the ones derived from the (possibly partial) case list */
  agg?: { stats: { active: number; critical: number; closed: number; avgResponseMin: number }; responders: { ngo: number; vet: number; shelter: number; volunteer: number } },
) {
  const open = cases.filter((c) => c.status !== "closed");
  const responded = cases.filter((c) => c.firstResponseAt);
  const avg = responded.length
    ? responded.reduce((a, c) => a + (c.firstResponseAt! - c.createdAt), 0) / responded.length / 60000
    : 0;
  return {
    stats: agg?.stats ?? {
      active: open.length,
      critical: open.filter((c) => c.priority === "critical").length,
      closed: cases.filter((c) => c.status === "closed").length,
      avgResponseMin: avg,
    },
    cases: open.map((c) => ({
      id: c.id,
      lat: Math.round(c.lat * 1000) / 1000,
      lng: Math.round(c.lng * 1000) / 1000,
      priority: c.priority,
      species: c.species,
      status: c.status,
    })),
    orgs: orgs
      .filter((o) => o.verified && o.kind !== "authority" && o.kind !== "volunteer")
      .map((o) => ({ id: o.id, name: o.name, kind: o.kind, lat: o.lat, lng: o.lng })),
    /** how many responders are on the network (volunteers are counted, never pinned, to protect them) */
    responders: agg?.responders ?? {
      ngo: orgs.filter((o) => o.kind === "ngo" && o.verified).length,
      vet: orgs.filter((o) => o.kind === "vet" && o.verified).length,
      shelter: orgs.filter((o) => o.kind === "shelter" && o.verified).length,
      volunteer: orgs.filter((o) => o.kind === "volunteer" && o.available).length,
    },
  };
}

function stripPii(c: Case): Case {
  return { ...c, reporterName: "", reporterContact: "", reporterEmail: undefined, messages: [] };
}

/** The reporter key hash is a credential: it never leaves the server in any view. */
const noSecrets = (c: Case): Case => ({ ...c, reporterKeyHash: undefined });

/**
 * Role-scoped snapshot for the staff console.
 * - ngo: its own cases in full (reporter contact only after accepting), other open cases for the map without PII
 * - vet: only patients referred to it
 * - admin: everything
 */
export function snapshotFor(
  session: StaffSession,
  all: { orgs: Org[]; cases: Case[]; notifications: Notification[]; audit: AuditEntry[] },
): AppState {
  // Other organisations' contact details and unverified applicants are for administrators only.
  const orgs =
    session.role === "admin"
      ? all.orgs
      : all.orgs
          .filter((o) => o.verified || o.id === session.orgId)
          .map((o) => (o.id === session.orgId ? o : { ...o, email: undefined, phone: undefined, contactName: undefined, address: undefined, reviewNote: undefined, registration: "" }));
  let cases: Case[];
  if (session.role === "volunteer") {
    const me = all.orgs.find((o) => o.id === session.orgId);
    const mine = (c: Case) => c.volunteer?.orgId === session.orgId && c.status !== "closed";
    const open = (c: Case) =>
      !!me && !!c.broadcast && !c.accepted && c.status !== "closed" && (!c.volunteer || c.volunteer.status === "helped") && eligibleVolunteers(c, [me], c.broadcast.radiusKm, c.broadcast.excluded).length > 0;
    cases = all.cases
      .filter((c) => mine(c) || open(c))
      .map((c) => {
        // A volunteer never sees the reporter's identity; they talk through the masked chat.
        const clean = { ...c, reporterName: "", reporterContact: "", reporterEmail: undefined, flags: [], declinedBy: [], reasons: [] };
        return mine(c) ? clean : { ...clean, messages: [], timeline: [] };
      });
    return {
      cases: cases.map(noSecrets),
      orgs: me ? [me] : [],
      notifications: all.notifications.filter((n) => n.to === `org:${session.orgId}`),
      audit: [],
    };
  } else if (session.role === "admin") {
    cases = all.cases;
  } else if (session.role === "vet") {
    cases = all.cases.filter((c) => c.vetId === session.orgId).map(stripPii);
  } else {
    cases = all.cases
      .filter((c) => c.status !== "closed" || c.orgId === session.orgId)
      .map((c) => (c.orgId === session.orgId && c.accepted ? c : stripPii(c)))
      .map((c) => (c.orgId === session.orgId ? c : { ...c, flags: [], declinedBy: [], timeline: [], description: "" }));
  }
  const target = session.role === "admin" ? "admin" : `org:${session.orgId}`;
  return {
    cases: cases.map(noSecrets),
    orgs,
    notifications: all.notifications.filter((n) => n.to === target),
    audit: session.role === "admin" ? all.audit : [],
  };
}
