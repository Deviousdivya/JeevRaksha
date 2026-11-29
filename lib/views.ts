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
}

const round = (n: number) => Math.round(n * 10000) / 10000;

export function publicCase(c: Case, orgs: Org[]): PublicCase {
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
  };
}

/** Coarse public map: no text, coordinates rounded to ~100 m. */
export function publicOverview(cases: Case[], orgs: Org[]) {
  const open = cases.filter((c) => c.status !== "closed");
  const responded = cases.filter((c) => c.firstResponseAt);
  const avg = responded.length
    ? responded.reduce((a, c) => a + (c.firstResponseAt! - c.createdAt), 0) / responded.length / 60000
    : 0;
  return {
    stats: {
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
      .filter((o) => o.verified && o.kind !== "authority")
      .map((o) => ({ id: o.id, name: o.name, kind: o.kind, lat: o.lat, lng: o.lng })),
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
  if (session.role === "admin") {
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
