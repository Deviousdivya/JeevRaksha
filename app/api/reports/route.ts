import { submitCase } from "@/lib/engine";
import { clientIp, fail, json, sameOrigin } from "@/lib/http";
import { rateLimit } from "@/lib/db";
import { withState } from "@/lib/repo";
import type { IncidentType } from "@/lib/types";

const TYPES: IncidentType[] = ["injured", "trapped", "sick", "attacked", "abandoned", "other"];
const SPECIES = ["dog", "cat", "cow", "buffalo", "horse", "bird", "monkey", "snake", "wildlife", "other"];
const MAX_PHOTO = 450_000;

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Public: a citizen files a report. It is written to the shared database the staff console reads. */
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
  const lat = Number(b.lat);
  const lng = Number(b.lng);
  if (!TYPES.includes(type)) return fail("Invalid incident type");
  if (!SPECIES.includes(species)) return fail("Invalid species");
  if (description.length < 5) return fail("Please describe what you see");
  if (!/^[0-9+\-\s()]{6,20}$/.test(contact)) return fail("A valid phone number is required");
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return fail("Valid location required");
  if (b.safetyAck !== true) return fail("Please confirm the safety notice");

  let photo: string | undefined;
  if (b.photo !== undefined && b.photo !== null && b.photo !== "") {
    if (typeof b.photo !== "string" || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(b.photo) || b.photo.length > MAX_PHOTO) {
      return fail("Photo must be a JPEG under ~300 KB");
    }
    photo = b.photo;
  }

  if (!(await rateLimit(`report:${clientIp(req)}`, 8, 60 * 60 * 1000))) {
    return fail("Too many reports from this network. If this is an emergency, call your local animal helpline.", 429);
  }

  const now = Date.now();
  const id = await withState({ recentSince: now - 3 * 60 * 60 * 1000 }, (s) => {
    const r = submitCase(
      s,
      { species, type, description, photo, lat, lng, landmark: str(b.landmark, 160), reporterName: str(b.name, 60), reporterContact: contact },
      now,
    );
    return { state: r.state, result: r.caseId };
  });
  return json({ id }, 201);
}
