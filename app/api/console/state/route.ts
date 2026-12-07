import { fail, getSession, json, originOf } from "@/lib/http";
import { features } from "@/lib/features";
import { createHash } from "node:crypto";
import { after } from "next/server";
import { maybePurgePersonalData, readAll, sweepIfDue } from "@/lib/repo";
import { snapshotFor } from "@/lib/views";

/** Role-scoped live snapshot. The console polls this; new citizen reports appear here within seconds. */
export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return fail("Not signed in", 401);
  await sweepIfDue(originOf(req)).catch(() => {});
  if (session.role === "admin") after(() => maybePurgePersonalData(features().retentionDays).catch(() => 0));
  const all = await readAll({
    target: session.role === "admin" ? "admin" : `org:${session.orgId}`,
    includeAudit: session.role === "admin",
    role: session.role,
    orgId: session.orgId,
  });
  // The console polls every few seconds and most polls find nothing new: answer those with a body-less 304.
  const body = JSON.stringify({ session, snapshot: snapshotFor(session, all) });
  const etag = `"${createHash("sha1").update(body).digest("base64url")}"`;
  const headers = { "Cache-Control": "no-store", ETag: etag };
  if (req.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers });
  return new Response(body, { headers: { ...headers, "Content-Type": "application/json" } });
}
