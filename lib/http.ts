import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { isSessionValid } from "./repo.ts";
import { SESSION_COOKIE, verifyToken, type StaffSession } from "./session.ts";

export function json(data: unknown, status = 200): NextResponse {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export const fail = (message: string, status = 400) => json({ error: message }, status);

export async function getSession(): Promise<StaffSession | null> {
  const jar = await cookies();
  const s = verifyToken(jar.get(SESSION_COOKIE)?.value);
  if (!s) return null;
  // Revocation: a disabled account or a password change invalidates existing cookies within seconds.
  return (await isSessionValid(s.userId, s.iat ?? 0)) ? s : null;
}

export function clientIp(req: Request): string {
  const xf = req.headers.get("x-forwarded-for");
  return (xf?.split(",")[0] ?? req.headers.get("x-real-ip") ?? "unknown").trim();
}

/** Reject cross-site form posts: state-changing requests must come from our own origin. */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true; // non-browser clients (curl) carry no ambient cookies to abuse
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export const isValidId = (s: string) => /^[A-Za-z0-9_-]{4,40}$/.test(s);

const buckets = new Map<string, { n: number; reset: number }>();
/** Cheap per-instance limiter for high-frequency, low-risk endpoints (geocoding). */
export function memLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || b.reset < now) {
    if (buckets.size > 5000) buckets.clear();
    buckets.set(key, { n: 1, reset: now + windowMs });
    return true;
  }
  b.n += 1;
  return b.n <= limit;
}

export const cached = (data: unknown, seconds: number) =>
  NextResponse.json(data, { headers: { "Cache-Control": `public, s-maxage=${seconds}, stale-while-revalidate=${seconds * 4}` } });

export function parseLatLng(v: string | null): { lat: number; lng: number } | null {
  const m = v?.match(/^(-?\d{1,3}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)$/);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

/** Public origin of this deployment, for links in emails. */
export function originOf(req: Request): string {
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? new URL(req.url).host;
  const proto = req.headers.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}
