import { features } from "./features.ts";
import { mailHtml, sendMail } from "./mailer.ts";
import { pool } from "./db.ts";
import type { Case, Org } from "./types.ts";

let lastRun = 0;

/**
 * Email community volunteers that were alerted about a case (in-app alerts already happened in the engine).
 * Runs at most every 20 s per instance, only when email is configured, and marks each volunteer as emailed so
 * nobody is mailed twice for the same case. Best-effort: failures never affect case handling.
 */
export async function sendPendingVolunteerEmails(origin: string): Promise<number> {
  const base = process.env.NEXT_PUBLIC_CONSOLE_URL || origin;
  if (!features().email || Date.now() - lastRun < 20_000) return 0;
  lastRun = Date.now();
  try {
    const cases = (await pool().query("SELECT data FROM cases WHERE status <> 'closed' AND data->'broadcast' IS NOT NULL")).rows.map((r) => r.data as Case);
    const pending = cases.filter((c) => c.broadcast && c.broadcast.notified.some((id) => !(c.broadcast!.emailed ?? []).includes(id)));
    if (!pending.length) return 0;
    const orgs = (await pool().query("SELECT data FROM orgs WHERE data->>'kind'='volunteer'")).rows.map((r) => r.data as Org);
    let sent = 0;
    for (const c of pending) {
      const todo = c.broadcast!.notified.filter((id) => !(c.broadcast!.emailed ?? []).includes(id)).slice(0, 25);
      for (const id of todo) {
        const v = orgs.find((o) => o.id === id);
        if (!v?.email) continue;
        const ok = await sendMail({
          to: v.email,
          subject: `A ${c.species} near you needs help`,
          text: `A ${c.species} (${c.type}) needs help close to you. Open the volunteer dashboard to see where and to claim it: ${base}/volunteer`,
          html: mailHtml(`A ${c.species} near you needs help`, [`No NGO has been able to respond, and you are one of the nearest volunteers. Only claim it if you can reach it safely. Never touch aggressive, venomous or wild animals.`], { label: "See where and claim", url: `${base}/volunteer` }),
        });
        if (ok) sent++;
      }
      await pool().query(
        "UPDATE cases SET data = jsonb_set(data, '{broadcast,emailed}', to_jsonb($2::text[])) WHERE id=$1",
        [c.id, [...new Set([...(c.broadcast!.emailed ?? []), ...todo])]],
      );
    }
    return sent;
  } catch (e) {
    console.error("volunteer emails failed:", (e as Error).message);
    return 0;
  }
}
