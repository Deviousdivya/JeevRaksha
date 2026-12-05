import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import type { Role } from "./types.ts";

export interface StaffSession {
  role: Exclude<Role, "citizen">;
  /** organisation id; "admin" for administrator accounts */
  orgId: string;
  /** display name (organisation name, or the administrator's name) */
  name: string;
  userId: string;
  email: string;
  /** issued-at (ms); sessions older than the last password change are rejected */
  iat?: number;
}

const TTL_MS = 12 * 60 * 60 * 1000;

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (s && s.length >= 16) return s;
  if (process.env.NODE_ENV === "production") throw new Error("SESSION_SECRET is not configured");
  return "dev-only-secret-change-me";
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

export function createToken(s: StaffSession, now = Date.now()): string {
  const payload = Buffer.from(JSON.stringify({ ...s, iat: now, exp: now + TTL_MS })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function verifyToken(token: string | undefined, now = Date.now()): StaffSession | null {
  if (!token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = sign(payload);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const d = JSON.parse(Buffer.from(payload, "base64url").toString());
    if (typeof d.exp !== "number" || d.exp < now) return null;
    if (!["ngo", "vet", "volunteer", "admin"].includes(d.role) || typeof d.orgId !== "string" || typeof d.name !== "string") return null;
    if (typeof d.userId !== "string" || typeof d.email !== "string") return null;
    return { role: d.role, orgId: d.orgId, name: d.name, userId: d.userId, email: d.email, iat: typeof d.iat === "number" ? d.iat : 0 };
  } catch {
    return null;
  }
}

export function hashCode(code: string): string {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(code, salt, 32).toString("hex")}`;
}

export function checkCode(code: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const a = Buffer.from(scryptSync(code, salt, 32).toString("hex"));
  const b = Buffer.from(hash);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function newTempPassword(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = randomBytes(14);
  let out = "";
  for (let i = 0; i < 14; i++) out += chars[bytes[i] % chars.length];
  return `${out.slice(0, 5)}-${out.slice(5, 10)}-${out.slice(10)}`;
}

export const MIN_PASSWORD = 10;
export function passwordProblem(p: string): string | null {
  if (p.length < MIN_PASSWORD) return `Password must be at least ${MIN_PASSWORD} characters`;
  if (p.length > 128) return "Password is too long";
  if (!/[A-Za-z]/.test(p) || !/[0-9]/.test(p)) return "Password must contain letters and numbers";
  return null;
}

export const SESSION_COOKIE = "jr_session";
export const SESSION_MAX_AGE_S = TTL_MS / 1000;
