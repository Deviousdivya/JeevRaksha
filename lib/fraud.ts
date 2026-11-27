import { haversineKm } from "./geo.ts";
import type { Case, IncidentType } from "./types.ts";

export interface FraudInput {
  type: IncidentType;
  description: string;
  lat: number;
  lng: number;
  hasPhoto: boolean;
  reporterContact: string;
}

const DUP_RADIUS_KM = 0.15;
const DUP_WINDOW_MS = 3 * 60 * 60 * 1000;
const RATE_WINDOW_MS = 60 * 60 * 1000;

/**
 * Heuristic duplicate / fake-report screening. Returns human-readable flags.
 * Flags never block a report outright (a real animal may be suffering) - they
 * lower trust and surface the case to admin review.
 */
export function screenReport(input: FraudInput, existing: Case[], now: number): { flags: string[]; duplicateOf?: string } {
  const flags: string[] = [];
  let duplicateOf: string | undefined;

  const dup = existing.find(
    (c) =>
      c.status !== "closed" &&
      c.type === input.type &&
      now - c.createdAt < DUP_WINDOW_MS &&
      haversineKm(c.lat, c.lng, input.lat, input.lng) < DUP_RADIUS_KM,
  );
  if (dup) {
    duplicateOf = dup.id;
    flags.push(`Possible duplicate of ${dup.id} (same type within ${Math.round(DUP_RADIUS_KM * 1000)} m)`);
  }

  const d = input.description.trim();
  if (d.length < 12) flags.push("Description is very short");
  if (/(.)\1{6,}/.test(d) || /^(test|asdf|qwerty|hello)\b/i.test(d)) flags.push("Description looks like spam or a test");
  if (!input.hasPhoto && d.length < 30) flags.push("No photo and little detail");

  const recent = existing.filter(
    (c) => c.reporterContact === input.reporterContact && now - c.createdAt < RATE_WINDOW_MS,
  ).length;
  if (recent >= 3) flags.push(`Reporter filed ${recent} reports in the last hour`);

  return { flags, duplicateOf };
}
