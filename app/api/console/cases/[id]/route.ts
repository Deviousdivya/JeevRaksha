import { fail, getSession, isValidId, json } from "@/lib/http";
import { readCase, readResponders } from "@/lib/repo";
import { publicCase } from "@/lib/views";

/** Case detail for signed-in staff. Reporter identity is included only for the responsible NGO (once accepted), the referred vet, and admin. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return fail("Not signed in", 401);
  const { id } = await ctx.params;
  if (!isValidId(id)) return fail("Not found", 404);
  const c = await readCase(id);
  if (!c) return fail("Case not found", 404);
  const orgs = await readResponders();
  const owner =
    session.role === "admin" ||
    (session.role === "ngo" && c.orgId === session.orgId && c.accepted) ||
    (session.role === "vet" && c.vetId === session.orgId);
  const volunteerOwner = session.role === "volunteer" && c.volunteer?.orgId === session.orgId && c.status !== "closed";
  return json({
    case: publicCase(c, orgs, owner || volunteerOwner),
    private: volunteerOwner
      ? { reporterName: "", reporterContact: "", reporterEmail: null, flags: [], reasons: [], escalations: c.escalations, messages: c.messages ?? [], ai: null }
      : owner
      ? { reporterName: c.reporterName, reporterContact: c.reporterContact, reporterEmail: c.reporterEmail ?? null, flags: c.flags, reasons: c.reasons, escalations: c.escalations, messages: c.messages ?? [], ai: c.ai ?? null }
      : null,
  });
}
