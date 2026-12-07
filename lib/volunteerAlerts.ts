import { features } from "./features.ts";
import { log } from "./log.ts";
import { mailHtml, sendMail } from "./mailer.ts";
import { pool } from "./db.ts";
import type { Case, Org } from "./types.ts";

let lastRun = 0;

/**
 * Email community volunteers that were alerted about a case (in-app alerts already happened in the engine).
 * Several server instances may run this at once, so each case is claimed under a row lock (SKIP LOCKED) and the
 * recipients are recorded as emailed BEFORE sending: a volunteer is mailed at most once per case, and two instances
 * never send the same mail. Best-effort: failures are logged and never affect case handling.
 */
export async function sendPendingVolunteerEmails(origin: string): Promise<number> {
  const base = process.env.NEXT_PUBLIC_CONSOLE_URL || origin;
  if (!features().email || Date.now() - lastRun < 20_000) return 0;
  lastRun = Date.now();
  let sent = 0;
  try {
    const ids = (
      await pool().query("SELECT id FROM cases WHERE status <> 'closed' AND data ? 'broadcast' AND jsonb_array_length(data->'broadcast'->'notified') > COALESCE(jsonb_array_length(data->'broadcast'->'emailed'), 0) LIMIT 25")
    ).rows.map((r) => r.id as string);
    for (const id of ids) {
      const client = await pool().connect();
      let todo: string[] = [];
      let c: Case | undefined;
      try {
        await client.query("BEGIN");
        const row = (await client.query("SELECT data FROM cases WHERE id=$1 FOR UPDATE SKIP LOCKED", [id])).rows[0];
        c = row?.data as Case | undefined;
        if (c?.broadcast && c.status !== "closed") {
          const done = new Set(c.broadcast.emailed ?? []);
          todo = c.broadcast.notified.filter((x) => !done.has(x)).slice(0, 25);
          if (todo.length) {
            await client.query("UPDATE cases SET data = jsonb_set(data, '{broadcast,emailed}', to_jsonb($2::text[])) WHERE id=$1", [id, [...done, ...todo]]);
          }
        }
        await client.query("COMMIT");
      } catch (e) {
        await client.query("ROLLBACK").catch(() => {});
        log("error", "volunteer email claim failed", { error: (e as Error).message });
        todo = [];
      } finally {
        client.release();
      }
      if (!c || !todo.length) continue;
      const orgs = (await pool().query("SELECT data FROM orgs WHERE id = ANY($1)", [todo])).rows.map((r) => r.data as Org);
      for (const v of orgs) {
        if (!v.email) continue;
        const ok = await sendMail({
          to: v.email,
          subject: `A ${c.species} near you needs help`,
          text: `A ${c.species} (${c.type}) needs help close to you. Open the volunteer dashboard to see where and to claim it: ${base}/volunteer`,
          html: mailHtml(`A ${c.species} near you needs help`, [`No NGO has been able to respond, and you are one of the nearest volunteers. Only claim it if you can reach it safely. Never touch aggressive, venomous or wild animals.`], { label: "See where and claim", url: `${base}/volunteer` }),
        });
        if (ok) sent++;
        else log("warn", "volunteer email not delivered", { caseId: c.id });
      }
    }
  } catch (e) {
    log("error", "volunteer emails failed", { error: (e as Error).message });
  }
  return sent;
}
