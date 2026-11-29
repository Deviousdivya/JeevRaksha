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

/**
 * Send an email through Resend. Never throws: email is best-effort and must not break the request that
 * triggered it. Returns whether the provider accepted the message.
 */
export async function sendMail(m: Mail): Promise<boolean> {
  if (!features().email) return false;
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.MAIL_FROM, to: [m.to], subject: m.subject, text: m.text, html: m.html }),
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) console.error("mail provider rejected message:", r.status);
    return r.ok;
  } catch (e) {
    console.error("mail send failed:", (e as Error).message);
    return false;
  }
}
