import { fail, getSession, json, originOf } from "@/lib/http";
import { features } from "@/lib/features";
import { maybePurgePersonalData, readAll, sweepEscalations } from "@/lib/repo";
import { snapshotFor } from "@/lib/views";

/** Role-scoped live snapshot. The console polls this; new citizen reports appear here within seconds. */
export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return fail("Not signed in", 401);
  await sweepEscalations(Date.now(), 0, originOf(req)).catch(() => {});
  if (session.role === "admin") void maybePurgePersonalData(features().retentionDays).catch(() => {});
  const all = await readAll({
    target: session.role === "admin" ? "admin" : `org:${session.orgId}`,
    includeAudit: session.role === "admin",
  });
  return json({ session, snapshot: snapshotFor(session, all) });
}
