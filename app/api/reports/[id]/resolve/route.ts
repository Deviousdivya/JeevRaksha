import { reporterResolve } from "@/lib/engine";
import { fail, isValidId, json, sameOrigin } from "@/lib/http";
import { keyMatches } from "@/lib/reporterKey";
import { readCase, withState } from "@/lib/repo";

const REASONS = ["safe", "moved", "false_alarm"] as const;

/** The reporter closes their own case (animal safe, moved on, or false alarm) while no NGO is working it. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return fail("Cross-site request blocked", 403);
  const { id } = await ctx.params;
  if (!isValidId(id)) return fail("Not found", 404);
  let b: { key?: unknown; reason?: unknown };
  try {
    b = await req.json();
  } catch {
    return fail("Invalid JSON");
  }
  const reason = REASONS.find((r) => r === b.reason);
  if (!reason) return fail("Choose a reason");
  const c = await readCase(id);
  if (!c || !keyMatches(c, b.key)) return fail("Not found", 404);
  if (c.status === "closed") return fail("This case is already closed", 409);
  if (c.accepted) return fail("A rescue team is already handling this case; they will close it when the animal is safe.", 409);
  await withState({ caseIds: [id] }, (s) => ({ state: reporterResolve(s, id, reason, Date.now()), result: null }));
  return json({ ok: true });
}
