import { features } from "./features.ts";

export interface Mail {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Branded, minimal HTML wrapper. All dynamic text is escaped. */
export function mailHtml(title: string, lines: string[], cta?: { label: string; url: string }): string {
  return `<!doctype html><html><body style="margin:0;background:#f6f8f7;font-family:Segoe UI,Roboto,Arial,sans-serif;color:#0f1a2b">
<div style="max-width:520px;margin:0 auto;padding:24px">
<div style="font-size:20px;font-weight:800;margin-bottom:16px">Jeev<span style="color:#157c52">Raksha</span></div>
<div style="background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:24px">
<h1 style="font-size:18px;margin:0 0 12px">${esc(title)}</h1>
${lines.map((l) => `<p style="margin:0 0 12px;line-height:1.5;font-size:14px">${esc(l)}</p>`).join("")}
${cta ? `<p style="margin:20px 0 0"><a href="${esc(cta.url)}" style="background:#157c52;color:#fff;text-decoration:none;padding:10px 18px;border-radius:10px;font-weight:600;font-size:14px">${esc(cta.label)}</a></p>` : ""}
</div>
<p style="font-size:11px;color:#64748b;margin-top:16px">You received this because of activity on JeevRaksha. In an emergency, call your local animal helpline.</p>
</div></body></html>`;
}

type Outcome = "sent" | "retry" | "reject";

/** One delivery attempt through Resend. "retry" = worth trying again later (network, 429, 5xx); "reject" = never will work. */
async function deliver(m: Mail): Promise<{ outcome: Outcome; error?: string }> {
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.MAIL_FROM, to: [m.to], subject: m.subject, text: m.text, html: m.html }),
      signal: AbortSignal.timeout(8000),
    });
    if (r.ok) return { outcome: "sent" };
    return { outcome: r.status === 429 || r.status >= 500 ? "retry" : "reject", error: `provider status ${r.status}` };
  } catch (e) {
    return { outcome: "retry", error: (e as Error).message };
  }
}

/**
 * Send an email. Never throws: email is best-effort and must not break the request that triggered it. A temporary
 * failure is saved to the outbox and retried by the heartbeat (see drainOutbox). Returns whether it went out now.
 */
export async function sendMail(m: Mail): Promise<boolean> {
  if (!features().email) return false;
  const r = await deliver(m);
  if (r.outcome === "sent") return true;
  console.error(JSON.stringify({ level: "warn", msg: "mail not delivered", outcome: r.outcome, error: r.error }));
  if (r.outcome === "retry") {
    try {
      const { pool } = await import("./db.ts");
      await pool().query("INSERT INTO email_outbox(to_addr,subject,body_text,body_html,next_at,created_at,last_error) VALUES($1,$2,$3,$4,$5,$5,$6)", [m.to, m.subject, m.text, m.html ?? null, Date.now() + 60_000, r.error ?? null]);
    } catch {
      /* the outbox itself is best-effort */
    }
  }
  return false;
}

const MAX_ATTEMPTS = 6;

/** Retry queued emails with exponential backoff (1, 2, 4, 8, 16 min), then give up. Safe to run concurrently. */
export async function drainOutbox(now = Date.now()): Promise<{ sent: number; failed: number }> {
  if (!features().email) return { sent: 0, failed: 0 };
  const { pool } = await import("./db.ts");
  const client = await pool().connect();
  let sent = 0;
  let failed = 0;
  try {
    await client.query("BEGIN");
    const rows = (await client.query("SELECT * FROM email_outbox WHERE sent_at IS NULL AND NOT failed AND next_at <= $1 ORDER BY next_at LIMIT 20 FOR UPDATE SKIP LOCKED", [now])).rows;
    for (const row of rows) {
      const r = await deliver({ to: row.to_addr, subject: row.subject, text: row.body_text, html: row.body_html ?? undefined });
      if (r.outcome === "sent") {
        await client.query("UPDATE email_outbox SET sent_at=$2, attempts=attempts+1 WHERE id=$1", [row.id, now]);
        sent++;
      } else {
        const attempts = row.attempts + 1;
        const dead = r.outcome === "reject" || attempts >= MAX_ATTEMPTS;
        await client.query("UPDATE email_outbox SET attempts=$2, failed=$3, next_at=$4, last_error=$5 WHERE id=$1", [row.id, attempts, dead, now + 60_000 * 2 ** (attempts - 1), r.error ?? null]);
        if (dead) failed++;
      }
    }
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    console.error(JSON.stringify({ level: "error", msg: "outbox drain failed", error: (e as Error).message }));
  } finally {
    client.release();
  }
  return { sent, failed };
}
