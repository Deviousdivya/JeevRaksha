import { json } from "@/lib/http";
import { readOrgs } from "@/lib/repo";

/** Names only, so the sign-in screen can offer a picker. */
export async function GET() {
  const orgs = await readOrgs();
  return json({
    orgs: orgs.filter((o) => o.kind === "ngo" || o.kind === "vet").map((o) => ({ id: o.id, name: o.name, kind: o.kind })),
  });
}
