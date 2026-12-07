import { fail, isValidId, json } from "@/lib/http";
import { readCaseByAnimal, readResponders } from "@/lib/repo";
import { publicCase } from "@/lib/views";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!isValidId(id)) return fail("Not found", 404);
  const c = await readCaseByAnimal(id);
  if (!c) return fail("Record not found", 404);
  return json({ case: publicCase(c, await readResponders()) });
}
