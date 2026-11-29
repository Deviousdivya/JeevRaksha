export type IncidentType = "injured" | "trapped" | "sick" | "attacked" | "abandoned" | "other";
export type Priority = "critical" | "high" | "medium" | "low";
export type CaseStatus = "reported" | "assigned" | "rescue" | "treatment" | "recovery" | "shelter" | "closed";
export type Outcome = "shelter" | "release";
export type OrgKind = "ngo" | "vet" | "shelter" | "authority";
export type Role = "citizen" | "ngo" | "vet" | "admin";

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
}

export interface Session {
  role: Role;
  orgId?: string;
  name: string;
}
