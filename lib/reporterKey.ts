import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { Case } from "./types.ts";

/** A private bearer secret handed to the reporter once. Only its hash is stored. */
export function newReporterKey(): string {
  return randomBytes(12).toString("base64url");
}

export const hashKey = (k: string) => createHash("sha256").update(k).digest("hex");

export function keyMatches(c: Pick<Case, "reporterKeyHash">, key: unknown): boolean {
  if (typeof key !== "string" || key.length < 8 || key.length > 64 || !c.reporterKeyHash) return false;
  const a = Buffer.from(hashKey(key));
  const b = Buffer.from(c.reporterKeyHash);
  return a.length === b.length && timingSafeEqual(a, b);
}
