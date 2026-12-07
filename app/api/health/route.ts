import { NextResponse } from "next/server";
import { dbSchemaVersion, ensureSchema, pool } from "@/lib/db";
import { features } from "@/lib/features";

/**
 * Liveness + readiness for uptime monitors and load balancers. Returns 503 when the database is unreachable or the
 * schema is older than this build expects. Exposes only counters and booleans, never configuration values.
 */
export async function GET() {
  const t0 = Date.now();
  let db = false;
  let schema: number | null = null;
  try {
    await ensureSchema();
    const r = await pool().query("SELECT (SELECT v FROM schema_meta WHERE k='version') AS v");
    db = true;
    schema = r.rows[0]?.v ?? null;
  } catch {
    db = false;
  }
  const migrated = schema !== null && schema >= dbSchemaVersion;
  const p = pool();
  const f = features();
  return NextResponse.json(
    {
      ok: db && migrated,
      db,
      dbMs: db ? Date.now() - t0 : null,
      schema: { current: schema, expected: dbSchemaVersion },
      pool: { total: p.totalCount, idle: p.idleCount, waiting: p.waitingCount },
      features: { email: f.email, ai: f.ai, cron: !!process.env.CRON_SECRET, alerts: !!process.env.ERROR_WEBHOOK_URL },
      time: new Date().toISOString(),
    },
    { status: db && migrated ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
