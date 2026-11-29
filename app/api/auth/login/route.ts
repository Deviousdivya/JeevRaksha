import { startSession } from "@/lib/authcookie";
import { rateLimit } from "@/lib/db";
import { clientIp, fail, json, sameOrigin } from "@/lib/http";
import { findUserByEmail, readOrgs } from "@/lib/repo";
import { checkCode } from "@/lib/session";

const DUMMY = "00:00";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail("Cross-site request blocked", 403);
  let b: { email?: unknown; password?: unknown };
  try {
    b = await req.json();
  } catch {
    return fail("Invalid JSON");
  }
  const email = typeof b.email === "string" ? b.email.trim().toLowerCase().slice(0, 200) : "";
  const password = typeof b.password === "string" ? b.password.slice(0, 200) : "";
  if (!email || !password) return fail("Email and password are required");
  if (!(await rateLimit(`login:${clientIp(req)}`, 15, 15 * 60 * 1000)) || !(await rateLimit(`login-acct:${email}`, 8, 15 * 60 * 1000))) {
    return fail("Too many sign-in attempts. Please wait 15 minutes and try again.", 429);
  }
  const user = await findUserByEmail(email);
  const ok = user ? checkCode(password, user.password_hash) : checkCode(password, DUMMY); // keep timing similar
  if (!user || !ok || user.disabled) return fail("Incorrect email or password", 401);

  let name = user.name;
  if (user.role !== "admin") {
    const org = (await readOrgs()).find((o) => o.id === user.org_id);
    if (!org) return fail("This organisation no longer exists", 401);
    name = org.name;
  }
  const session = { role: user.role, orgId: user.org_id ?? "admin", name, userId: user.id, email: user.email };
  await startSession(session);
  return json({ session });
}
