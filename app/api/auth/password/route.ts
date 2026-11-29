import { fail, getSession, json, sameOrigin } from "@/lib/http";
import { rateLimit } from "@/lib/db";
import { findUserById, setUserPassword } from "@/lib/repo";
import { checkCode, hashCode, passwordProblem } from "@/lib/session";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail("Cross-site request blocked", 403);
  const session = await getSession();
  if (!session) return fail("Not signed in", 401);
  let b: { current?: unknown; next?: unknown };
  try {
    b = await req.json();
  } catch {
    return fail("Invalid JSON");
  }
  const current = typeof b.current === "string" ? b.current : "";
  const next = typeof b.next === "string" ? b.next : "";
  const problem = passwordProblem(next);
  if (problem) return fail(problem);
  if (!(await rateLimit(`pw:${session.userId}`, 8, 15 * 60 * 1000))) return fail("Too many attempts. Try again later.", 429);
  const user = await findUserById(session.userId);
  if (!user || user.disabled || !checkCode(current, user.password_hash)) return fail("Current password is incorrect", 403);
  await setUserPassword(user.id, hashCode(next));
  return json({ ok: true });
}
