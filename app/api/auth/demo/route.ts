import { DEMO_PASSWORD, demoEmail } from "@/lib/demo";
import { json } from "@/lib/http";
import { readResponders } from "@/lib/repo";

/** Lists the sample accounts (and their public demo password) only while the sample network still exists. */
export async function GET() {
  const orgs = (await readResponders()).filter((o) => o.demo && (o.kind === "ngo" || o.kind === "vet"));
  return json({
    active: orgs.length > 0,
    password: orgs.length ? DEMO_PASSWORD : undefined,
    accounts: orgs.map((o) => ({ name: o.name, kind: o.kind, email: demoEmail(o.id), verified: o.verified })),
  });
}
