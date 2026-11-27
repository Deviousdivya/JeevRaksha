import { isValidId } from "@/lib/http";
import { readPhoto } from "@/lib/repo";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!isValidId(id)) return new Response("Not found", { status: 404 });
  const url = await readPhoto(id);
  const m = url?.match(/^data:(image\/jpeg);base64,(.+)$/);
  if (!m) return new Response("Not found", { status: 404 });
  return new Response(Buffer.from(m[2], "base64"), {
    headers: { "Content-Type": m[1], "Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff" },
  });
}
