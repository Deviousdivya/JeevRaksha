import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { features } from "@/lib/features";

/** Liveness + dependency check for uptime monitors. Exposes only booleans, never configuration values. */
export async function GET() {
  const t0 = Date.now();
  let db = false;
  try {
    await pool().query("SELECT 1");
    db = true;
  } catch {
    db = false;
  }
  const f = features();
  return NextResponse.json(
    { ok: db, db, dbMs: db ? Date.now() - t0 : null, features: { email: f.email, ai: f.ai }, time: new Date().toISOString() },
    { status: db ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
