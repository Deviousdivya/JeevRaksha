import { addMessage } from "@/lib/engine";
import { clientIp, fail, isValidId, json, memLimit, sameOrigin } from "@/lib/http";
import { keyMatches } from "@/lib/reporterKey";
import { readCase, withState } from "@/lib/repo";

/** Reporter reads the conversation with the rescue team. Authorised by the private reporter key. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!isValidId(id)) return fail("Not found", 404);
  const key = new URL(req.url).searchParams.get("key");
  const c = await readCase(id);
  if (!c || !keyMatches(c, key)) return fail("Not found", 404);
  return json({ messages: c.messages ?? [], closed: c.status === "closed" });
}

/** Reporter posts a message. No phone numbers change hands. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return fail("Cross-site request blocked", 403);
  const { id } = await ctx.params;
  if (!isValidId(id)) return fail("Not found", 404);
  if (!memLimit(`msg:${id}:${clientIp(req)}`, 12, 60_000)) return fail("You are sending messages too quickly", 429);
  let b: { key?: unknown; text?: unknown };
  try {
    b = await req.json();
  } catch {
    return fail("Invalid JSON");
  }
  const text = typeof b.text === "string" ? b.text.trim() : "";
  if (!text) return fail("Write a message first");
  const c = await readCase(id);
  if (!c || !keyMatches(c, b.key)) return fail("Not found", 404);
  if (c.status === "closed") return fail("This case is closed", 409);
  const messages = await withState({ caseIds: [id] }, (s) => {
    const next = addMessage(s, id, "reporter", text, "Reporter", Date.now());
    return { state: next, result: next.cases.find((x) => x.id === id)?.messages ?? [] };
  });
  return json({ messages });
}
