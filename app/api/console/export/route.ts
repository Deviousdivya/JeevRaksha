import { ensureSchema, pool } from "@/lib/db";
import { fail, getSession } from "@/lib/http";
import type { Case, Org } from "@/lib/types";

/** Spreadsheet formula injection guard: a cell starting with = + - @ would execute in Excel/Sheets. */
const cell = (v: unknown): string => {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};
const row = (cols: unknown[]) => cols.map(cell).join(",");

/** Admin CSV exports. Case exports omit reporter personal data. Every export is written to the audit log. */
export async function GET(req: Request) {
  const s = await getSession();
  if (!s) return fail("Not signed in", 401);
  if (s.role !== "admin") return fail("Admin only", 403);
  const type = new URL(req.url).searchParams.get("type");
  await ensureSchema();
  const p = pool();
  let lines: string[];

  if (type === "cases") {
    const rows = (await p.query("SELECT data FROM cases ORDER BY created_at DESC LIMIT 5000")).rows.map((r) => r.data as Case);
    lines = [row(["id", "created", "status", "priority", "species", "type", "landmark", "lat", "lng", "responder", "accepted", "first_response_min", "escalations", "outcome", "closed"])];
    for (const c of rows) {
      lines.push(
        row([
          c.id,
          new Date(c.createdAt).toISOString(),
          c.status,
          c.priority,
          c.species,
          c.type,
          c.landmark,
          c.lat,
          c.lng,
          c.orgId ?? "",
          c.accepted,
          c.firstResponseAt ? ((c.firstResponseAt - c.createdAt) / 60000).toFixed(1) : "",
          c.escalations,
          c.outcome ?? "",
          c.closedAt ? new Date(c.closedAt).toISOString() : "",
        ]),
      );
    }
  } else if (type === "orgs") {
    const rows = (await p.query("SELECT data FROM orgs ORDER BY id")).rows.map((r) => r.data as Org);
    lines = [row(["id", "name", "kind", "registration", "status", "email", "phone", "address", "lat", "lng", "species"])];
    for (const o of rows) lines.push(row([o.id, o.name, o.kind, o.registration, o.verified ? "approved" : o.rejected ? "rejected" : "pending", o.email ?? "", o.phone ?? "", o.address ?? "", o.lat, o.lng, o.species.join(";")]));
  } else if (type === "audit") {
    const rows = (await p.query("SELECT data FROM audit ORDER BY at DESC LIMIT 5000")).rows.map((r) => r.data as { at: number; actor: string; action: string; detail: string });
    lines = [row(["time", "actor", "action", "detail"])];
    for (const a of rows) lines.push(row([new Date(a.at).toISOString(), a.actor, a.action, a.detail]));
  } else {
    return fail("type must be cases, orgs or audit");
  }

  const id = `a_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  await p.query("INSERT INTO audit(id,at,data) VALUES($1,$2,$3)", [id, Date.now(), JSON.stringify({ id, at: Date.now(), actor: s.email, action: `export.${type}`, detail: `${lines.length - 1} rows` })]);
  return new Response("﻿" + lines.join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="jeevraksha-${type}-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
