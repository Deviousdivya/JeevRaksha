import { cached, clientIp, fail, memLimit, parseLatLng } from "@/lib/http";
import { searchPlaces } from "@/lib/geocode";

/** Address / place autocomplete. `near=lat,lng` biases results toward the user's area. */
export async function GET(req: Request) {
  if (!memLimit(`geo:${clientIp(req)}`, 90, 60_000)) return fail("Too many requests", 429);
  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 120);
  if (q.length < 3) return cached({ places: [] }, 60);
  const near = parseLatLng(url.searchParams.get("near"));
  try {
    const rounded = near ? { lat: Math.round(near.lat * 10) / 10, lng: Math.round(near.lng * 10) / 10 } : undefined;
    return cached({ places: await searchPlaces(q, rounded) }, 3600);
  } catch {
    return fail("Search is temporarily unavailable", 502);
  }
}
