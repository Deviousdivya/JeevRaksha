import { reporterEscalate } from "@/lib/engine";
import { clientIp, fail, isValidId, json, memLimit, sameOrigin } from "@/lib/http";
import { keyMatches } from "@/lib/reporterKey";
import { readCase, withState } from "@/lib/repo";

/**
 * "Still no help?": the reporter widens the volunteer search and alerts the administrators. Authorised by the
 * private reporter key, rate-limited per case, and a no-op once an NGO or volunteer is already on it.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return fail("Cross-site request blocked", 403);
  const { id } = await ctx.params;
  if (!isValidId(id)) return fail("Not found", 404);
  if (!memLimit(`esc:${id}:${clientIp(req)}`, 6, 60 * 60_000)) return fail("You have asked for help several times already. Please wait a little.", 429);
  let b: { key?: unknown };
  try {
    b = await req.json();
  } catch {
    return fail("Invalid JSON");
  }
  const c = await readCase(id);
  if (!c || !keyMatches(c, b.key)) return fail("Not found", 404);
  if (c.status === "closed") return fail("This case is closed", 409);
  if (c.accepted) return fail("A rescue team is already responding", 409);
  const out = await withState({ caseIds: [id] }, (s) => {
    const next = reporterEscalate(s, id, Date.now());
    const after = next.cases.find((x) => x.id === id)!;
    return { state: next, result: { changed: next !== s, radiusKm: after.broadcast?.radiusKm ?? 0, notified: after.broadcast?.notified.length ?? 0 } };
  });
  if (!out.changed) return fail("We just alerted people for you. Please give them a few minutes, or share the case yourself.", 429);
  return json(out);
}
