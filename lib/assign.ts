import { haversineKm } from "./geo.ts";
import type { Case, Org } from "./types.ts";

export interface Candidate {
  org: Org;
  distanceKm: number;
  score: number;
}

/**
 * Rank eligible responders for a case. Eligible = verified NGO, currently available,
 * not previously declined, and able to handle the species. Lower score is better.
 */
export function rankResponders(
  c: Pick<Case, "lat" | "lng" | "species" | "declinedBy" | "priority">,
  orgs: Org[],
  exclude: string[] = [],
): Candidate[] {
  const species = c.species.toLowerCase();
  return orgs
    .filter((o) => o.kind === "ngo" && o.verified && o.available)
    .filter((o) => !c.declinedBy.includes(o.id) && !exclude.includes(o.id))
    .filter((o) => o.species.includes("all") || o.species.includes(species))
    .map((org) => {
      const distanceKm = haversineKm(c.lat, c.lng, org.lat, org.lng);
      // Specialists are preferred over generalists when distances are close.
      const specialistBonus = org.species.includes(species) ? -1.5 : 0;
      // Critical cases weight distance more heavily: every km costs more.
      const w = c.priority === "critical" ? 1.5 : 1;
      return { org, distanceKm, score: distanceKm * w + specialistBonus };
    })
    .sort((a, b) => a.score - b.score);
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
