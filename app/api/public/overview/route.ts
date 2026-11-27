import { json } from "@/lib/http";
import { readOverview, sweepEscalations } from "@/lib/repo";
import { publicOverview } from "@/lib/views";

export async function GET() {
  await sweepEscalations().catch(() => {});
  const { cases, orgs } = await readOverview();
  return json(publicOverview(cases, orgs));
}
