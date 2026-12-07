import { fail, json, originOf } from "@/lib/http";
import { log } from "@/lib/log";
import { drainOutbox } from "@/lib/mailer";
import { runMaintenance } from "@/lib/maintenance";
import { sweepEscalations } from "@/lib/repo";

/**
 * The scheduled heartbeat (every 1-5 minutes; see .github/workflows/sweep.yml or Vercel Cron). It escalates overdue
 * cases even when nobody has a page open, emails alerted volunteers, and runs housekeeping. Secured by CRON_SECRET.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return fail("Unauthorized", 401);
  const t0 = Date.now();
  const escalated = await sweepEscalations(Date.now(), 0, originOf(req));
  const outbox = await drainOutbox().catch(() => null);
  const maintenance = await runMaintenance().catch((e) => {
    log("error", "maintenance failed", { error: (e as Error).message });
    return null;
  });
  log("info", "cron heartbeat", { escalated, ms: Date.now() - t0, outbox, maintenance });
  return json({ escalated, outbox, maintenance });
}
