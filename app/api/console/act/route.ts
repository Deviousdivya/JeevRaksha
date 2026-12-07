import { after } from "next/server";
import {
  acceptCase,
  addMessage,
  addTreatment,
  advanceCase,
  adminCloseCase,
  assignResources,
  BROADCAST_TIERS,
  broadcastToVolunteers,
  claimCase,
  confirmReached,
  declineCase,
  markReceived,
  volunteerStep,
  type VolunteerStep,
  startTrip,
  stopTrip,
  rejectOrg,
  runEscalation,
  setOrgAvailable,
  setOrgVerified,
  updateOrgProfile,
} from "@/lib/engine";
import { pool, removeDemoData } from "@/lib/db";
import { fail, getSession, isValidId, json, originOf, sameOrigin } from "@/lib/http";
import { mailHtml, sendMail } from "@/lib/mailer";
import { createAdminUser, findUserById, forgetSessionCache, readAll, readCase, readOrg, setUserDisabled, setUserPassword, withState } from "@/lib/repo";
import { hashCode, newTempPassword, passwordProblem, type StaffSession } from "@/lib/session";
import { SLA_MINUTES } from "@/lib/triage";
import type { Case, Outcome, Treatment } from "@/lib/types";
import { snapshotFor } from "@/lib/views";

const ngoStages: Case["status"][] = ["assigned", "rescue", "recovery", "shelter"];
const RECOVERY: Treatment["recovery"][] = ["critical", "stable", "improving", "recovered"];
const SPECIES = ["dog", "cat", "cow", "buffalo", "horse", "bird", "monkey", "snake", "wildlife", "other", "all"];
const s = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const strList = (v: unknown, maxItems: number, maxLen: number) =>
  Array.isArray(v) ? v.map((x) => s(x, maxLen)).filter(Boolean).slice(0, maxItems) : [];
const slaFor = (c: { priority: keyof typeof SLA_MINUTES }) => SLA_MINUTES[c.priority];

type Body = Record<string, unknown> & { action?: string };

class HttpError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

async function snapshot(session: StaffSession) {
  const all = await readAll({ target: session.role === "admin" ? "admin" : `org:${session.orgId}`, includeAudit: session.role === "admin", role: session.role, orgId: session.orgId });
  return snapshotFor(session, all);
}

/**
 * All staff mutations go through here. The session decides who you are and the case/org row decides what you may
 * touch - nothing the client sends (names, org ids) is trusted for authorisation.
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

  try {
    // ---------------- organisation / account level ----------------
    if (action === "markRead") {
      const target = session.role === "admin" ? "admin" : `org:${session.orgId}`;
      await pool().query("UPDATE notifications SET data = jsonb_set(data,'{read}','true') WHERE to_key=$1", [target]);
      return json({ snapshot: await snapshot(session) });
    }

    if (action === "availability") {
      if (session.role === "admin") throw new HttpError("denied", 403);
      await withState({ orgIds: [session.orgId] }, (st) => ({ state: setOrgAvailable(st, session.orgId, b.available === true, now), result: null }));
      return json({ snapshot: await snapshot(session) });
    }

    if (action === "updateProfile") {
      if (session.role === "admin") throw new HttpError("denied", 403);
      const species = strList(b.species, 12, 20).filter((x) => SPECIES.includes(x));
      const rescuers = strList(b.rescuers, 25, 60);
      const vehicles = strList(b.vehicles, 25, 80);
      if (session.role === "ngo" && rescuers.length === 0) throw new HttpError("An NGO needs at least one rescuer", 400);
      if (session.role === "volunteer" && species.length === 0) throw new HttpError("Pick at least one kind of animal you are comfortable helping", 400);
      const radiusKm = Math.max(1, Math.min(40, Math.round(Number(b.radiusKm) || 15)));
      await withState({ orgIds: [session.orgId] }, (st) => ({
        state: updateOrgProfile(
          st,
          session.orgId,
          session.role === "ngo"
            ? { species: species.length ? species : ["all"], rescuers, vehicles, phone: s(b.phone, 20) }
            : session.role === "volunteer"
              ? { species: species.filter((x) => x !== "all"), radiusKm, hasVehicle: b.hasVehicle === true, phone: s(b.phone, 20) }
              : { phone: s(b.phone, 20) },
          session.name,
          now,
        ),
        result: null,
      }));
      return json({ snapshot: await snapshot(session) });
    }

    const adminOnly = ["approve", "reject", "revoke", "removeDemo", "addAdmin", "resetPassword", "disableUser"];
    if (adminOnly.includes(String(action))) {
      if (session.role !== "admin") throw new HttpError("Admin only", 403);

      if (action === "approve" || action === "reject" || action === "revoke") {
        const orgId = s(b.orgId, 40);
        if (!isValidId(orgId)) throw new HttpError("Invalid organisation", 400);
        const note = s(b.note, 300);
        if (action === "reject" && note.length < 3) throw new HttpError("Please give the applicant a short reason", 400);
        const target = (await readOrg(orgId)) ?? undefined;
        if (target?.email) {
          const origin = originOf(req);
          after(async () => {
            await sendMail({
              to: target.email!,
              subject: action === "reject" ? "Your JeevRaksha application" : action === "approve" ? "Your organisation is approved" : "Your JeevRaksha access has changed",
              text:
                action === "approve"
                  ? `${target.name} is approved on JeevRaksha. Sign in to start receiving nearby cases: ${origin}/login`
                  : action === "reject"
                    ? `${target.name} could not be approved. Reason: ${note}`
                    : `Verification for ${target.name} was revoked.`,
              html: mailHtml(
                action === "approve" ? "You're approved" : action === "reject" ? "Application not approved" : "Access changed",
                [action === "approve" ? `${target.name} is now a verified responder. You'll start receiving nearby cases.` : action === "reject" ? `We could not approve ${target.name}. Reason: ${note}` : `Verification for ${target.name} was revoked.`],
                action === "approve" ? { label: "Open the console", url: `${origin}/login` } : undefined,
              ),
            });
          });
        }
        await withState({ orgIds: [orgId] }, (st) => {
          if (!st.orgs.some((o) => o.id === orgId)) throw new HttpError("Organisation not found", 404);
          return {
            state: action === "reject" ? rejectOrg(st, orgId, note, session.email, now) : setOrgVerified(st, orgId, action === "approve", session.email, now, note),
            result: null,
          };
        });
      } else if (action === "removeDemo") {
        extra = { removed: await removeDemoData() };
      } else if (action === "addAdmin") {
        const email = s(b.email, 200).toLowerCase();
        const name = s(b.name, 80);
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new HttpError("Enter a valid email", 400);
        if (name.length < 2) throw new HttpError("Name is required", 400);
        const temp = newTempPassword();
        const r = await createAdminUser(email, name, hashCode(temp));
        if (!r.ok) throw new HttpError(r.error ?? "Could not create user", 409);
        extra = { tempPassword: temp, email };
      } else if (action === "resetPassword" || action === "disableUser") {
        const userId = s(b.userId, 40);
        const target = isValidId(userId) ? await findUserById(userId) : null;
        if (!target) throw new HttpError("User not found", 404);
        if (action === "resetPassword") {
          const temp = newTempPassword();
          await setUserPassword(target.id, hashCode(temp));
          forgetSessionCache(target.id);
          extra = { tempPassword: temp, email: target.email };
        } else {
          if (target.id === session.userId) throw new HttpError("You cannot disable your own account", 400);
          await setUserDisabled(target.id, b.disabled !== false);
          forgetSessionCache(target.id);
        }
      }
      return json({ snapshot: await snapshot(session), ...extra });
    }

    // ---------------- case level ----------------
    const caseId = s(b.caseId, 40);
    if (!isValidId(caseId)) throw new HttpError("Invalid case", 400);

    await withState({ caseIds: [caseId] }, (st) => {
      const c = st.cases.find((x) => x.id === caseId);
      if (!c) throw new HttpError("Case not found", 404);
      const isNgo = session.role === "ngo" && c.orgId === session.orgId;
      const isVet = session.role === "vet" && c.vetId === session.orgId;
      const isAdmin = session.role === "admin";
      const isVol = session.role === "volunteer" && c.volunteer?.orgId === session.orgId;
      const me = st.orgs.find((o) => o.id === session.orgId);
      if ((isNgo || isVet) && me && !me.verified) throw new HttpError("Your organisation is awaiting verification", 403);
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
          // Starting the rescue also starts live location sharing, so the reporter can watch the rescuer arrive.
          if (isNgo && c.status === "assigned" && next.cases.find((x) => x.id === caseId)?.status === "rescue") {
            next = startTrip(next, caseId, session.name, now);
          }
          break;
        }
        case "startTrip":
          if (!isNgo && !isVol) throw new HttpError("denied", 403);
          next = startTrip(st, caseId, isVol ? session.name.trim().split(/\s+/)[0] : session.name, now, isVol ? "volunteer" : "ngo");
          break;
        case "confirmReached":
          if (!isNgo && !isVol) throw new HttpError("denied", 403);
          next = confirmReached(st, caseId, isVol ? session.name.trim().split(/\s+/)[0] : session.name, now);
          break;
        case "stopTrip":
          if (!isNgo && !isVol) throw new HttpError("denied", 403);
          next = stopTrip(st, caseId);
          break;
        case "received":
          if (!isVet) throw new HttpError("denied", 403);
          next = markReceived(st, caseId, session.orgId, now);
          break;
        case "claim": {
          if (session.role !== "volunteer") throw new HttpError("denied", 403);
          next = claimCase(st, caseId, session.orgId, now);
          if (next === st) {
            if (c.volunteer && c.volunteer.status !== "helped") throw new HttpError("Another volunteer has already claimed this case", 409);
            throw new HttpError("You cannot claim this case right now (out of your range, a case type that needs a verified volunteer, or you already have the maximum open)", 409);
          }
          break;
        }
        case "volStep": {
          if (!isVol) throw new HttpError("denied", 403);
          const step = s(b.step, 20) as VolunteerStep;
          if (!["en_route", "on_scene", "helped", "release"].includes(step)) throw new HttpError("Unknown step", 400);
          next = volunteerStep(st, caseId, session.orgId, step, s(b.note, 300), now);
          if (next === st) throw new HttpError(step === "helped" ? "Tell the reporter briefly what you did" : "That step is not available right now", 409);
          break;
        }
        case "broadcast": {
          if (!isAdmin) throw new HttpError("denied", 403);
          const radius = Number(b.radiusKm);
          const tier = BROADCAST_TIERS.includes(radius) ? radius : BROADCAST_TIERS[1];
          next = broadcastToVolunteers(st, caseId, tier, "Administrator asked for more help", now, session.email);
          break;
        }
        case "closeCase": {
          if (!isAdmin) throw new HttpError("denied", 403);
          const note = s(b.note, 300);
          if (note.length < 3) throw new HttpError("Please give a short reason", 400);
          next = adminCloseCase(st, caseId, note, session.email, now);
          break;
        }
        case "message": {
          const ok = isAdmin || (isNgo && c.accepted) || isVet || isVol;
          if (!ok) throw new HttpError("denied", 403);
          const text = s(b.text, 500);
          if (!text) throw new HttpError("Write a message first", 400);
          next = addMessage(st, caseId, "responder", text, isAdmin ? "Administrator" : session.name, now);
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
    const origin = originOf(req);
    after(async () => {
      try {
        const c = await readCase(caseId);
        if (!c?.reporterEmail) return;
        const last = c.timeline[c.timeline.length - 1];
        const line = action === "message" ? "The rescue team sent you a message. Open the tracker to read and reply." : last?.text ?? "Your case was updated.";
        await sendMail({
          to: c.reporterEmail,
          subject: `Update on your report ${c.id}`,
          text: `${line} Track it live: ${origin}/track/${c.id}`,
          html: mailHtml(`Update on ${c.id}`, [line], { label: "Open the live tracker", url: `${origin}/track/${c.id}` }),
        });
      } catch (e) {
        console.error("reporter email failed:", (e as Error).message);
      }
    });
    return json({ snapshot: await snapshot(session) });
  } catch (e) {
    if (e instanceof HttpError) return e.status === 403 && e.message === "denied" ? fail("You are not allowed to do that on this case", 403) : fail(e.message, e.status);
    throw e;
  }
}
