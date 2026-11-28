import { cached, clientIp, fail, memLimit, parseLatLng } from "@/lib/http";
import { drivingRoute } from "@/lib/geocode";

/** Driving route + ETA between two points (used for responder -> animal). */
export async function GET(req: Request) {
  if (!memLimit(`geo:${clientIp(req)}`, 60, 60_000)) return fail("Too many requests", 429);
  const u = new URL(req.url);
  const from = parseLatLng(u.searchParams.get("from"));
  const to = parseLatLng(u.searchParams.get("to"));
  if (!from || !to) return fail("from and to (lat,lng) required");
  try {
    const route = await drivingRoute(from, to);
    return cached({ route }, 120);
  } catch {
    return fail("Routing is temporarily unavailable", 502);
  }
}
