import { NextResponse } from "next/server";
import { rankResponders } from "@/lib/assign";
import { SEED_ORGS } from "@/lib/seed";
import { triage } from "@/lib/triage";
import type { IncidentType } from "@/lib/types";

/** Preview which responders would be matched for a location + species. */
export async function POST(req: Request) {
  let b: { lat?: number; lng?: number; species?: string; type?: IncidentType; description?: string };
  try {
    b = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (typeof b.lat !== "number" || typeof b.lng !== "number" || Math.abs(b.lat) > 90 || Math.abs(b.lng) > 180) {
    return NextResponse.json({ error: "lat/lng required" }, { status: 400 });
  }
  const species = String(b.species ?? "dog");
  const t = triage({ type: b.type ?? "injured", species, description: String(b.description ?? "") });
  const ranked = rankResponders({ lat: b.lat, lng: b.lng, species, declinedBy: [], priority: t.priority }, SEED_ORGS);
  return NextResponse.json({
    priority: t.priority,
    candidates: ranked.slice(0, 5).map((r) => ({ id: r.org.id, name: r.org.name, distanceKm: +r.distanceKm.toFixed(2) })),
  });
}
