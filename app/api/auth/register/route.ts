import { startSession } from "@/lib/authcookie";
import { rateLimit } from "@/lib/db";
import { clientIp, fail, json, sameOrigin } from "@/lib/http";
import { rebroadcastWaiting } from "@/lib/engine";
import { registerOrganisation, withState } from "@/lib/repo";
import { hashCode, passwordProblem, type StaffSession } from "@/lib/session";

const SPECIES = ["dog", "cat", "cow", "buffalo", "horse", "bird", "monkey", "snake", "wildlife", "other", "all"];
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const list = (v: unknown, maxItems: number, maxLen: number): string[] =>
  Array.isArray(v) ? v.map((x) => str(x, maxLen)).filter(Boolean).slice(0, maxItems) : [];

/**
 * Self-service onboarding for NGOs and veterinarians. Creates a PENDING organisation plus its first login;
 * the organisation receives no cases until an administrator approves it.
 */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail("Cross-site request blocked", 403);
  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return fail("Invalid JSON");
  }
  const kind = b.kind === "vet" ? "vet" : b.kind === "volunteer" ? "volunteer" : b.kind === "ngo" ? "ngo" : null;
  const name = str(b.name, 120);
  const registration = kind === "volunteer" ? `VOL-${Math.random().toString(36).slice(2, 8).toUpperCase()}` : str(b.registration, 60);
  const contactName = kind === "volunteer" ? str(b.name, 80) : str(b.contactName, 80);
  const radiusKm = Math.max(1, Math.min(40, Math.round(Number(b.radiusKm) || 15)));
  const email = str(b.email, 200).toLowerCase();
  const phone = str(b.phone, 20);
  const address = str(b.address, 240);
  const lat = Number(b.lat);
  const lng = Number(b.lng);
  const password = typeof b.password === "string" ? b.password : "";
  const species = list(b.species, 12, 20).filter((s) => SPECIES.includes(s));
  const rescuers = list(b.rescuers, 25, 60);
  const vehicles = list(b.vehicles, 25, 80);

  if (!kind) return fail("Choose NGO, Veterinarian or Volunteer");
  if (kind === "volunteer" && b.pledge !== true) return fail("Please accept the volunteer safety pledge");
  if (name.length < (kind === "volunteer" ? 2 : 3)) return fail(kind === "volunteer" ? "Your name is required" : "Organisation name is required");
  if (registration.length < 3) return fail("A registration / licence number is required for verification");
  if (contactName.length < 2) return fail("Contact person name is required");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return fail("Enter a valid email address");
  if (!/^[0-9+\-\s()]{6,20}$/.test(phone)) return fail("Enter a valid phone number");
  if (address.length < 5) return fail("Address is required");
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) {
    return fail("Pin your base location on the map");
  }
  if (kind === "ngo" && rescuers.length === 0) return fail("Add at least one rescuer so cases can be assigned");
  const pw = passwordProblem(password);
  if (pw) return fail(pw);
  if (!(await rateLimit(`register:${clientIp(req)}`, 6, 60 * 60 * 1000))) return fail("Too many registrations from this network. Try again later.", 429);

  const r = await registerOrganisation({ kind, name, registration, contactName, email, phone, address, lat, lng, species, rescuers, vehicles, passwordHash: hashCode(password), radiusKm, hasVehicle: b.hasVehicle === true });
  if (!r.ok) return fail(r.error, 409);
  if (kind === "volunteer") {
    // Offer the newcomer any case already waiting in their range (best effort: sign-up must never fail because of this).
    await withState({ openReported: true }, (s) => ({ state: rebroadcastWaiting(s, Date.now()), result: null })).catch(() => {});
  }
  const session: StaffSession = { role: kind, orgId: r.orgId, name, userId: r.userId, email };
  await startSession(session);
  return json({ session }, 201);
}
