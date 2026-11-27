import { cookies } from "next/headers";
import { rateLimit } from "@/lib/db";
import { clientIp, fail, json, sameOrigin } from "@/lib/http";
import { readCodeHash, readOrgs } from "@/lib/repo";
import { checkCode, createToken, SESSION_COOKIE, SESSION_MAX_AGE_S } from "@/lib/session";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail("Cross-site request blocked", 403);
  let b: { orgId?: unknown; code?: unknown };
  try {
    b = await req.json();
  } catch {
    return fail("Invalid JSON");
  }
  const orgId = typeof b.orgId === "string" ? b.orgId : "";
  const code = typeof b.code === "string" ? b.code.trim() : "";
  if (!orgId || !code) return fail("Organisation and access code are required");
  if (!(await rateLimit(`login:${clientIp(req)}`, 10, 15 * 60 * 1000))) return fail("Too many attempts. Try again in 15 minutes.", 429);

  const stored = await readCodeHash(orgId);
  const ok = stored ? checkCode(code, stored) : checkCode(code, "00:00"); // keep timing similar for unknown ids
  if (!stored || !ok) return fail("Invalid organisation or access code", 401);

  let session;
  if (orgId === "admin") {
    session = { role: "admin" as const, orgId: "admin", name: "Administrator" };
  } else {
    const org = (await readOrgs()).find((o) => o.id === orgId);
    if (!org || (org.kind !== "ngo" && org.kind !== "vet")) return fail("Invalid organisation or access code", 401);
    session = { role: org.kind, orgId: org.id, name: org.name };
  }
  (await cookies()).set(SESSION_COOKIE, createToken(session), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_S,
  });
  return json({ session });
}
