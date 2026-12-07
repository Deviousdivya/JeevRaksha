import { cached, originOf } from "@/lib/http";
import { readOverview, sweepIfDue } from "@/lib/repo";
import { publicOverview } from "@/lib/views";

/** Public map + counters. Cached at the CDN for a few seconds so thousands of viewers cost one database read. */
export async function GET(req: Request) {
  await sweepIfDue(originOf(req)).catch(() => {});
  const { cases, orgs, stats, responders } = await readOverview();
  return cached(publicOverview(cases, orgs, { stats, responders }), 5);
}
