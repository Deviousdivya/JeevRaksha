import { after } from "next/server";
import { assessWithClaude } from "@/lib/aitriage";
import { rateLimit } from "@/lib/db";
import { turnstileEnabled, verifyTurnstile } from "@/lib/turnstile";
import { applyAiAssessment, submitCase } from "@/lib/engine";
import { features } from "@/lib/features";
import { clientIp, fail, json, originOf, sameOrigin } from "@/lib/http";
import { isJpegDataUrl } from "@/lib/validate";
import { mailHtml, sendMail } from "@/lib/mailer";
import { hashKey, newReporterKey } from "@/lib/reporterKey";
import { withState } from "@/lib/repo";
import type { IncidentType } from "@/lib/types";

const TYPES: IncidentType[] = ["injured", "trapped", "sick", "attacked", "abandoned", "other"];
const SPECIES = ["dog", "cat", "cow", "buffalo", "horse", "bird", "monkey", "snake", "wildlife", "other"];
const MAX_PHOTO = 450_000;

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/**
 * Public: a citizen files a report. The case is triaged by rules and dispatched immediately; an AI vision review
 * runs AFTER the response and can only raise urgency, so it never delays help. Returns a private reporter key
 * that authorises messaging and data erasure for this case.
 */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail("Cross-site request blocked", 403);
  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return fail("Invalid JSON");
  }
  const type = b.type as IncidentType;
  const species = str(b.species, 20).toLowerCase();
  const description = str(b.description, 1000);
  const contact = str(b.contact, 20);
  const email = str(b.email, 200).toLowerCase();
  const lat = Number(b.lat);
  const lng = Number(b.lng);
  if (!TYPES.includes(type)) return fail("Invalid incident type");
  if (!SPECIES.includes(species)) return fail("Invalid species");
  if (description.length < 5) return fail("Please describe what you see");
  if (!/^[0-9+\-\s()]{6,20}$/.test(contact)) return fail("A valid phone number is required");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return fail("That email address looks invalid");
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return fail("Valid location required");
  if (b.safetyAck !== true) return fail("Please confirm the safety notice");

  let photo: string | undefined;
  if (b.photo !== undefined && b.photo !== null && b.photo !== "") {
    if (!isJpegDataUrl(b.photo, MAX_PHOTO)) return fail("Photo must be a JPEG under ~300 KB");
    photo = b.photo as string;
  }

  // Bot check. A report saved offline cannot carry a fresh token, so those get a much stricter rate limit instead.
  if (turnstileEnabled()) {
    const human = await verifyTurnstile(b.turnstile, clientIp(req));
    if (!human && !(b.queued === true && (await rateLimit(`report-q:${clientIp(req)}`, 3, 60 * 60 * 1000)))) {
      return fail("Please complete the human check and try again.", 400);
    }
  }
  if (!(await rateLimit(`report:${clientIp(req)}`, 8, 60 * 60 * 1000))) {
    return fail("Too many reports from this network. If this is an emergency, call your local animal helpline.", 429);
  }

  const now = Date.now();
  const key = newReporterKey();
  const id = await withState({ recentSince: now - 3 * 60 * 60 * 1000, near: [{ lat, lng }] }, (s) => {
    const r = submitCase(
      s,
      {
        species,
        type,
        description,
        photo,
        lat,
        lng,
        landmark: str(b.landmark, 160),
        reporterName: str(b.name, 60),
        reporterContact: contact,
        reporterEmail: email || undefined,
        reporterKeyHash: hashKey(key),
      },
      now,
    );
    return { state: r.state, result: r.caseId };
  });

  const origin = originOf(req);
  after(async () => {
    // 1) AI second opinion: strictly additive, silently skipped when unavailable.
    if (features().ai) {
      const ai = await assessWithClaude({ type, species, description, photo });
      if (ai) {
        try {
          await withState({ caseIds: [id] }, (s) => ({ state: applyAiAssessment(s, id, ai.assessment, ai.advice, Date.now()), result: null }));
        } catch (e) {
          console.error("could not apply AI assessment:", (e as Error).message);
        }
      }
    }
    // 2) Confirmation email, if the reporter asked for updates.
    if (email) {
      await sendMail({
        to: email,
        subject: `Your report ${id} was received`,
        text: `Your report ${id} was received and sent to the nearest verified rescuer. Track it live: ${origin}/track/${id}`,
        html: mailHtml("Report received", [`Your report ${id} was sent to the nearest verified rescuer. Keep your phone nearby - they may call for directions.`], { label: "Track this case", url: `${origin}/track/${id}` }),
      });
    }
  });

  return json({ id, key }, 201);
}
