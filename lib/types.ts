export type IncidentType = "injured" | "trapped" | "sick" | "attacked" | "abandoned" | "other";
export type Priority = "critical" | "high" | "medium" | "low";
export type CaseStatus = "reported" | "assigned" | "rescue" | "treatment" | "recovery" | "shelter" | "closed";
export type Outcome = "shelter" | "release";
export type OrgKind = "ngo" | "vet" | "shelter" | "authority" | "volunteer";
export type Role = "citizen" | "ngo" | "vet" | "volunteer" | "admin";

export interface Org {
  id: string;
  name: string;
  kind: OrgKind;
  lat: number;
  lng: number;
  verified: boolean;
  available: boolean;
  /** species this org can handle; "all" means any */
  species: string[];
  rescuers: string[];
  vehicles: string[];
  registration: string;
  /** set when an admin rejects the application (verified stays false) */
  rejected?: boolean;
  reviewNote?: string;
  contactName?: string;
  email?: string;
  phone?: string;
  address?: string;
  createdAt?: number;
  /** sample organisation shipped with the demo dataset */
  demo?: boolean;
  /** volunteers: how far they are willing to travel (km) */
  radiusKm?: number;
  /** volunteers: can transport an animal */
  hasVehicle?: boolean;
}

export interface TimelineEvent {
  at: number;
  status: CaseStatus | "escalated" | "declined" | "note";
  text: string;
  by: string;
}

export interface Treatment {
  at: number;
  vetId: string;
  diagnosis: string;
  treatment: string;
  medicines: string;
  recovery: "critical" | "stable" | "improving" | "recovered";
}

export interface Case {
  id: string;
  animalId: string;
  species: string;
  type: IncidentType;
  description: string;
  photo?: string;
  lat: number;
  lng: number;
  landmark: string;
  reporterName: string;
  reporterContact: string;
  createdAt: number;
  priority: Priority;
  score: number;
  reasons: string[];
  advice: string[];
  status: CaseStatus;
  /** org currently offered/assigned the case */
  orgId?: string;
  accepted: boolean;
  declinedBy: string[];
  /** when the current offer was made; used for the SLA timer */
  offeredAt: number;
  escalations: number;
  escalatedToAuthority: boolean;
  rescuer?: string;
  vehicle?: string;
  vetId?: string;
  outcome?: Outcome;
  flags: string[];
  timeline: TimelineEvent[];
  treatments: Treatment[];
  firstResponseAt?: number;
  closedAt?: number;
  /** part of the sample dataset */
  demo?: boolean;
  /** optional email for status updates (private) */
  reporterEmail?: string;
  /** sha-256 of the reporter's private key; authorises messaging and data erasure by the reporter */
  reporterKeyHash?: string;
  /** masked conversation between reporter and responders (no phone numbers exchanged) */
  messages?: CaseMessage[];
  /** vision/LLM second opinion, applied after the report is accepted */
  ai?: AiAssessment;
  /** latest GPS fix from the rescuer's device, present only while a trip is active */
  live?: LiveFix;
  /** the rescuer's journey to the animal */
  trip?: Trip;
  /** vet confirmed the animal arrived at the clinic */
  receivedAt?: number;
  /** the community volunteer currently helping, if any */
  volunteer?: VolunteerClaim;
  /** the case has been opened to nearby community volunteers */
  broadcast?: Broadcast;
  /** last time the reporter pushed for more help (rate limit) */
  nudgedAt?: number;
}

export interface VolunteerClaim {
  orgId: string;
  name: string;
  claimedAt: number;
  updatedAt: number;
  status: "claimed" | "en_route" | "on_scene" | "helped";
  note?: string;
}

export interface Broadcast {
  at: number;
  radiusKm: number;
  /** volunteer org ids that were alerted */
  notified: string[];
  /** volunteers who released the case: never alerted again for it */
  excluded: string[];
  /** volunteers already emailed about this case */
  emailed?: string[];
  reason: string;
}

export interface LiveFix {
  lat: number;
  lng: number;
  /** accuracy radius in metres */
  acc: number;
  at: number;
  speed?: number;
  heading?: number;
}

export interface Trip {
  active: boolean;
  /** who is travelling: the responding NGO or a community volunteer */
  by?: "ngo" | "volunteer";
  phase: "en_route" | "on_scene";
  startedAt: number;
  /** auto-detected: GPS came within range of the animal */
  arrivedAt?: number;
  /** confirmed by the rescuer: they are with the animal */
  reachedAnimalAt?: number;
  /** breadcrumb trail [lat, lng, time] */
  trail: [number, number, number][];
}

export interface CaseMessage {
  id: string;
  at: number;
  from: "reporter" | "responder";
  by: string;
  text: string;
}

export interface AiAssessment {
  model: string;
  at: number;
  severity: number;
  confidence: number;
  speciesSeen: string;
  speciesMatches: boolean;
  injuries: string[];
  hazards: string[];
  summary: string;
  language: string;
  looksReal: boolean;
}

export interface Notification {
  id: string;
  at: number;
  /** "citizen:<caseId>" | "org:<orgId>" | "admin" */
  to: string;
  caseId: string;
  text: string;
  read: boolean;
}

export interface AuditEntry {
  id: string;
  at: number;
  actor: string;
  action: string;
  detail: string;
}

export interface AppState {
  cases: Case[];
  orgs: Org[];
  notifications: Notification[];
  audit: AuditEntry[];
  /** active (accepted, not closed) case count per responder; server-populated for dispatch */
  load?: Record<string, number>;
  /** active community-volunteer claims per volunteer org; server-populated */
  volunteerLoad?: Record<string, number>;
}

export interface Session {
  role: Role;
  orgId?: string;
  name: string;
}
