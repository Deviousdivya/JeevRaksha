import { haversineKm } from "@/lib/geo";
import { recordLocation } from "@/lib/engine";
import { fail, getSession, isValidId, json, memLimit, sameOrigin } from "@/lib/http";
import { withState } from "@/lib/repo";

type Out = { code: 200; arrived: boolean; distanceM: number } | { code: 403 } | { code: 409 };
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

/**
 * Live location from the responding NGO's device. Only the NGO that accepted the case may post, only while its
 * trip is active, and the position is stored for that trip only (cleared when the animal is handed over).
 */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail("Cross-site request blocked", 403);
  const session = await getSession();
  if (!session) return fail("Not signed in", 401);
  if (session.role !== "ngo" && session.role !== "volunteer") return fail("Only the responding NGO or volunteer can share a live location", 403);
  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return fail("Invalid JSON");
  }
  const caseId = typeof b.caseId === "string" ? b.caseId : "";
  if (!isValidId(caseId)) return fail("Invalid case");
  const lat = num(b.lat);
  const lng = num(b.lng);
  if (lat === undefined || lng === undefined || Math.abs(lat) > 90 || Math.abs(lng) > 180) return fail("Invalid position");
  if (!memLimit(`loc:${session.userId}:${caseId}`, 40, 60_000)) return fail("Sending location too quickly", 429);

  const now = Date.now();
  const out = await withState<Out>({ caseIds: [caseId] }, (s) => {
    const c = s.cases.find((x) => x.id === caseId);
    const mine = session.role === "volunteer" ? c?.volunteer?.orgId === session.orgId : !!c && c.orgId === session.orgId && c.accepted;
    if (!c || !mine) return { state: s, result: { code: 403 as const } };
    if (!c.trip?.active) return { state: s, result: { code: 409 as const } };
    const next = recordLocation(s, caseId, { lat, lng, acc: num(b.acc) ?? 100, at: now, speed: num(b.speed), heading: num(b.heading) }, now);
    const after = next.cases.find((x) => x.id === caseId)!;
    return {
      state: next,
      result: { code: 200 as const, arrived: !!after.trip?.arrivedAt, distanceM: Math.round(haversineKm(lat, lng, c.lat, c.lng) * 1000) },
    };
  });
  if (out.code === 403) return fail("This case is not assigned to your organisation", 403);
  if (out.code === 409) return fail("Start the trip first", 409);
  const ok = out as Extract<Out, { code: 200 }>;
  return json({ ok: true, arrived: ok.arrived, distanceM: ok.distanceM });
}
