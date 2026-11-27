import { fail, isValidId, json } from "@/lib/http";
import { readCase, readOrgs, sweepEscalations } from "@/lib/repo";
import { publicCase } from "@/lib/views";

/** Public live tracking. Polled by the report site; also runs the lazy escalation sweep. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!isValidId(id)) return fail("Not found", 404);
  await sweepEscalations().catch(() => {});
  const c = await readCase(id);
  if (!c) return fail("Case not found", 404);
  return json({ case: publicCase(c, await readOrgs()) });
}
