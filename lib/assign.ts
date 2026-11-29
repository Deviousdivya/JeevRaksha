import { haversineKm } from "./geo.ts";
import type { Case, Org } from "./types.ts";

export interface Candidate {
  org: Org;
  distanceKm: number;
  /** active cases this responder already has */
  activeCases: number;
  specialist: boolean;
  score: number;
}

/** Each case a responder is already handling costs the same as this many extra kilometres of travel. */
export const LOAD_PENALTY_KM = 1.5;

/** A responder is never offered a case farther away than this: a rescue 400 km away is not a rescue. */
export const MAX_DISPATCH_KM = 60;

/**
 * Rank eligible responders for a case. Eligible = verified NGO, currently available, not previously declined,
 * and able to handle the species. Lower score is better. The score is distance, nudged by specialism (prefer
 * species experts) and by current workload (don't bury the nearest NGO while a slightly farther one is idle).
 */
export function rankResponders(
  c: Pick<Case, "lat" | "lng" | "species" | "declinedBy" | "priority">,
  orgs: Org[],
  exclude: string[] = [],
  load: Record<string, number> = {},
  maxKm: number = MAX_DISPATCH_KM,
): Candidate[] {
  const species = c.species.toLowerCase();
  return orgs
    .filter((o) => o.kind === "ngo" && o.verified && o.available)
    .filter((o) => !c.declinedBy.includes(o.id) && !exclude.includes(o.id))
    .filter((o) => o.species.includes("all") || o.species.includes(species))
    .map((org) => {
      const distanceKm = haversineKm(c.lat, c.lng, org.lat, org.lng);
      const specialist = org.species.includes(species);
      const activeCases = load[org.id] ?? 0;
      // Critical cases weight distance more heavily: every km costs more, workload matters less.
      const w = c.priority === "critical" ? 1.5 : 1;
      const loadCost = activeCases * LOAD_PENALTY_KM * (c.priority === "critical" ? 0.5 : 1);
      return { org, distanceKm, activeCases, specialist, score: distanceKm * w + (specialist ? -1.5 : 0) + loadCost };
    })
    .filter((c) => c.distanceKm <= maxKm)
    .sort((a, b) => a.score - b.score);
}

/** Plain-language reason shown on the case timeline so dispatch is never a black box. */
export function explainMatch(c: Candidate, species: string): string {
  const parts = [`${c.distanceKm.toFixed(1)} km away`];
  if (c.specialist) parts.push(`handles ${species}s`);
  parts.push(c.activeCases === 0 ? "no active cases" : `${c.activeCases} active case${c.activeCases === 1 ? "" : "s"}`);
  return parts.join(", ");
}

export function nearestVet(c: Pick<Case, "lat" | "lng">, orgs: Org[], exclude: string[] = []): Org | undefined {
  return orgs
    .filter((o) => o.kind === "vet" && o.verified && o.available && !exclude.includes(o.id))
    .sort((a, b) => haversineKm(c.lat, c.lng, a.lat, a.lng) - haversineKm(c.lat, c.lng, b.lat, b.lng))[0];
}

export function nearestShelter(c: Pick<Case, "lat" | "lng">, orgs: Org[]): Org | undefined {
  return orgs
    .filter((o) => o.kind === "shelter" && o.verified && o.available)
    .sort((a, b) => haversineKm(c.lat, c.lng, a.lat, a.lng) - haversineKm(c.lat, c.lng, b.lat, b.lng))[0];
}
