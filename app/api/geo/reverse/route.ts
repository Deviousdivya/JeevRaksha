import { cached, clientIp, fail, memLimit, parseLatLng } from "@/lib/http";
import { reverseGeocode } from "@/lib/geocode";

export async function GET(req: Request) {
  if (!memLimit(`geo:${clientIp(req)}`, 90, 60_000)) return fail("Too many requests", 429);
  const p = parseLatLng(new URL(req.url).searchParams.get("at"));
  if (!p) return fail("at=lat,lng required");
  try {
    // ~11 m grid keeps the cache effective without losing street-level accuracy
    const place = await reverseGeocode(Math.round(p.lat * 1e4) / 1e4, Math.round(p.lng * 1e4) / 1e4);
    return cached({ place }, 86400);
  } catch {
    return fail("Address lookup is temporarily unavailable", 502);
  }
}
