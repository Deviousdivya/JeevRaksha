import { fail, getSession, json } from "@/lib/http";
import { listUsers } from "@/lib/repo";

export async function GET() {
  const s = await getSession();
  if (!s) return fail("Not signed in", 401);
  if (s.role !== "admin") return fail("Admin only", 403);
  return json({ users: await listUsers() });
}
