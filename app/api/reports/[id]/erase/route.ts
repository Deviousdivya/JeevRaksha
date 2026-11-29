import { eraseReporterData } from "@/lib/engine";
import { fail, isValidId, json, sameOrigin } from "@/lib/http";
import { pool } from "@/lib/db";
import { keyMatches } from "@/lib/reporterKey";
import { readCase, withState } from "@/lib/repo";

/** "Delete my data": the reporter erases their name, contact, email, photo and messages from a case. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return fail("Cross-site request blocked", 403);
  const { id } = await ctx.params;
  if (!isValidId(id)) return fail("Not found", 404);
  let b: { key?: unknown };
  try {
    b = await req.json();
  } catch {
    return fail("Invalid JSON");
  }
  const c = await readCase(id);
  if (!c || !keyMatches(c, b.key)) return fail("Not found", 404);
  await withState({ caseIds: [id] }, (s) => ({ state: eraseReporterData(s, id, Date.now()), result: null }));
  await pool().query("DELETE FROM photos WHERE case_id=$1", [id]);
  return json({ ok: true });
}
