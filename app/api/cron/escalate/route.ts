import { fail, json } from "@/lib/http";
import { sweepEscalations } from "@/lib/repo";

/** Scheduled safety net for the escalation sweep (Vercel Cron). Pages also sweep lazily whenever they poll. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return fail("Unauthorized", 401);
  return json({ escalated: await sweepEscalations() });
}
