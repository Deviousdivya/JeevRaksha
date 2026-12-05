import { json, originOf } from "@/lib/http";
import { readOverview, sweepEscalations } from "@/lib/repo";
import { publicOverview } from "@/lib/views";

export async function GET(req: Request) {
  await sweepEscalations(Date.now(), 0, originOf(req)).catch(() => {});
  const { cases, orgs } = await readOverview();
  return json(publicOverview(cases, orgs));
}
