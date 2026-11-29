import { ensureSchema, pool } from "@/lib/db";
import { features } from "@/lib/features";
import { fail, getSession, json } from "@/lib/http";

/** Admin-only go-live checklist data. Returns booleans/counts, never secrets. */
export async function GET(req: Request) {
  const s = await getSession();
  if (!s) return fail("Not signed in", 401);
  if (s.role !== "admin") return fail("Admin only", 403);
  await ensureSchema();
  const t0 = Date.now();
  const [sampleOrgs, sampleCases, admins, pending] = await Promise.all([
    pool().query("SELECT count(*)::int AS n FROM orgs WHERE data->>'demo'='true'"),
    pool().query("SELECT count(*)::int AS n FROM cases WHERE data->>'demo'='true'"),
    pool().query("SELECT email FROM users WHERE role='admin' AND NOT disabled"),
    pool().query("SELECT count(*)::int AS n FROM orgs WHERE (data->>'verified')::boolean=false AND data->>'rejected' IS DISTINCT FROM 'true' AND data->>'demo' IS DISTINCT FROM 'true'"),
  ]);
  const f = features();
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "";
  const emails = admins.rows.map((r) => r.email as string);
  return json({
    email: f.email,
    ai: f.ai,
    retentionDays: f.retentionDays,
    sampleOrgs: sampleOrgs.rows[0].n,
    sampleCases: sampleCases.rows[0].n,
    adminCount: emails.length,
    placeholderAdmin: emails.some((e) => e.endsWith(".example")),
    pendingApplications: pending.rows[0].n,
    host,
    customDomain: !!host && !host.endsWith(".vercel.app") && !host.startsWith("localhost"),
    dbMs: Date.now() - t0,
  });
}
