import {
  acceptCase,
  addTreatment,
  advanceCase,
  assignResources,
  declineCase,
  runEscalation,
  setOrgAvailable,
  setOrgVerified,
} from "@/lib/engine";
import { resetAll, pool } from "@/lib/db";
import { fail, getSession, isValidId, json, sameOrigin } from "@/lib/http";
import { readAll, withState, writeCodeHash } from "@/lib/repo";
import { hashCode, newAccessCode, type StaffSession } from "@/lib/session";
import { SLA_MINUTES } from "@/lib/triage";
import type { Case, Outcome, Treatment } from "@/lib/types";
import { snapshotFor } from "@/lib/views";

const ngoStages: Case["status"][] = ["assigned", "rescue", "recovery", "shelter"];
const RECOVERY: Treatment["recovery"][] = ["critical", "stable", "improving", "recovered"];
const s = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const slaFor = (c: { priority: keyof typeof SLA_MINUTES }) => SLA_MINUTES[c.priority];

type Body = Record<string, unknown> & { action?: string };

async function snapshot(session: StaffSession) {
  const all = await readAll({ target: session.role === "admin" ? "admin" : `org:${session.orgId}`, includeAudit: session.role === "admin" });
  return snapshotFor(session, all);
}

/**
 * All staff mutations go through here. The session decides who you are and the case row decides what you may touch -
 * nothing the client sends (names, org ids) is trusted for authorisation.
 */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail("Cross-site request blocked", 403);
  const session = await getSession();
  if (!session) return fail("Not signed in", 401);
  let b: Body;
  try {
    b = await req.json();
  } catch {
    return fail("Invalid JSON");
  }
  const action = b.action;
  const now = Date.now();
  let extra: Record<string, unknown> = {};

  // ---- organisation-level actions ----
  if (action === "markRead") {
    const target = session.role === "admin" ? "admin" : `org:${session.orgId}`;
    await pool().query("UPDATE notifications SET data = jsonb_set(data,'{read}','true') WHERE to_key=$1", [target]);
    return json({ snapshot: await snapshot(session) });
  }
  if (action === "availability") {
    if (session.role === "admin") return fail("Forbidden", 403);
    await withState({}, (st) => ({ state: setOrgAvailable(st, session.orgId, b.available === true, now), result: null }));
    return json({ snapshot: await snapshot(session) });
  }
  if (action === "verify" || action === "revoke" || action === "resetCode" || action === "fastForward" || action === "resetDemo") {
    if (session.role !== "admin") return fail("Admin only", 403);
    if (action === "verify" || action === "revoke" || action === "resetCode") {
      const orgId = s(b.orgId, 40);
      if (!isValidId(orgId)) return fail("Invalid organisation");
      if (action === "resetCode") {
        const known = (await readAll({ target: "x", includeAudit: false })).orgs.find((o) => o.id === orgId);
        if (!known || (known.kind !== "ngo" && known.kind !== "vet")) return fail("That organisation has no console login");
        const code = newAccessCode();
        await writeCodeHash(orgId, hashCode(code));
        extra = { newCode: code, orgName: known.name };
      } else {
        await withState({}, (st) => ({ state: setOrgVerified(st, orgId, action === "verify", "Admin", now), result: null }));
      }
    } else if (action === "fastForward") {
      await withState({ openReported: true }, (st) => ({ state: runEscalation(st, now + 10 * 60_000, slaFor), result: null }));
    } else {
      await resetAll();
    }
    return json({ snapshot: await snapshot(session), ...extra });
  }

  // ---- case-level actions ----
  const caseId = s(b.caseId, 40);
  if (!isValidId(caseId)) return fail("Invalid case");
  const denied = () => fail("You are not allowed to do that on this case", 403);

  try {
    await withState({ caseIds: [caseId] }, (st) => {
      const c = st.cases.find((x) => x.id === caseId);
      if (!c) throw new HttpError("Case not found", 404);
      const isNgo = session.role === "ngo" && c.orgId === session.orgId;
      const isVet = session.role === "vet" && c.vetId === session.orgId;
      const isAdmin = session.role === "admin";
      let next = st;

      switch (action) {
        case "accept":
          if (!isNgo) throw new HttpError("denied", 403);
          next = acceptCase(st, caseId, session.orgId, now);
          break;
        case "decline":
          if (!isNgo) throw new HttpError("denied", 403);
          next = declineCase(st, caseId, session.orgId, now);
          break;
        case "assign": {
          if (!isNgo) throw new HttpError("denied", 403);
          const org = st.orgs.find((o) => o.id === session.orgId)!;
          const rescuer = s(b.rescuer, 60);
          const vehicle = s(b.vehicle, 80);
          if (!org.rescuers.includes(rescuer)) throw new HttpError("Unknown rescuer", 400);
          if (vehicle && !org.vehicles.includes(vehicle)) throw new HttpError("Unknown vehicle", 400);
          next = assignResources(st, caseId, rescuer, vehicle, org.name, now);
          break;
        }
        case "advance": {
          const allowed = isAdmin || (isNgo && ngoStages.includes(c.status)) || (isVet && c.status === "treatment");
          if (!allowed) throw new HttpError("denied", 403);
          const outcome = b.outcome === "shelter" || b.outcome === "release" ? (b.outcome as Outcome) : undefined;
          next = advanceCase(st, caseId, isAdmin ? "Admin" : session.name, now, outcome);
          break;
        }
        case "treatment": {
          if (!isVet) throw new HttpError("denied", 403);
          const diagnosis = s(b.diagnosis, 300);
          if (!diagnosis) throw new HttpError("Diagnosis is required", 400);
          const recovery = RECOVERY.includes(b.recovery as Treatment["recovery"]) ? (b.recovery as Treatment["recovery"]) : "stable";
          next = addTreatment(st, caseId, session.orgId, { diagnosis, treatment: s(b.treatment, 400), medicines: s(b.medicines, 300), recovery }, now);
          break;
        }
        default:
          throw new HttpError("Unknown action", 400);
      }
      return { state: next, result: null };
    });
  } catch (e) {
    if (e instanceof HttpError) return e.status === 403 ? denied() : fail(e.message, e.status);
    throw e;
  }
  return json({ snapshot: await snapshot(session) });
}

class HttpError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}
