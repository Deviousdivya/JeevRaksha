import { rateLimit } from "@/lib/db";
import { clientIp, fail, json, sameOrigin } from "@/lib/http";
import { consumeResetToken, setUserPassword } from "@/lib/repo";
import { hashCode, passwordProblem } from "@/lib/session";

/** Finish a password reset with the emailed single-use token. Existing sessions stop working. */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail("Cross-site request blocked", 403);
  let b: { token?: unknown; password?: unknown };
  try {
    b = await req.json();
  } catch {
    return fail("Invalid JSON");
  }
  const token = typeof b.token === "string" ? b.token.slice(0, 100) : "";
  const password = typeof b.password === "string" ? b.password : "";
  const problem = passwordProblem(password);
  if (problem) return fail(problem);
  if (!token) return fail("This reset link is invalid or has expired", 400);
  if (!(await rateLimit(`reset:${clientIp(req)}`, 10, 60 * 60 * 1000))) return fail("Too many attempts. Try again later.", 429);
  const userId = await consumeResetToken(token);
  if (!userId) return fail("This reset link is invalid or has expired", 400);
  await setUserPassword(userId, hashCode(password));
  return json({ ok: true });
}
