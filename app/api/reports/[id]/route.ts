import { fail, isValidId, json, originOf } from "@/lib/http";
import { keyMatches } from "@/lib/reporterKey";
import { readCase, readOrgs, sweepEscalations } from "@/lib/repo";
import { publicCase } from "@/lib/views";

/** Public live tracking. Polled by the report site; also runs the lazy escalation sweep. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!isValidId(id)) return fail("Not found", 404);
  await sweepEscalations(Date.now(), 0, originOf(req)).catch(() => {});
  const c = await readCase(id);
  if (!c) return fail("Case not found", 404);
  // The reporter (holding the private key) sees the rescuer's precise live position; anyone else gets it blurred.
  const exact = keyMatches(c, new URL(req.url).searchParams.get("key"));
  return json({ case: publicCase(c, await readOrgs(), exact), exact });
}
