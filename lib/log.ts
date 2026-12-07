/**
 * Structured (one JSON object per line) logging, so any log platform (Vercel, Datadog, Loki, CloudWatch) can
 * filter by level and field. Never pass personal data (names, phones, emails, coordinates) in `fields`.
 */
type Level = "info" | "warn" | "error";

export function log(level: Level, msg: string, fields: Record<string, unknown> = {}): void {
  const line = JSON.stringify({ t: new Date().toISOString(), level, msg, ...fields });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

/** Forward a server error to an optional Slack/Discord-compatible webhook (ERROR_WEBHOOK_URL). Never throws. */
export async function notifyOps(text: string): Promise<void> {
  const url = process.env.ERROR_WEBHOOK_URL;
  if (!url) return;
  try {
    await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: text.slice(0, 1500), content: text.slice(0, 1500) }),
      signal: AbortSignal.timeout(4000),
    });
  } catch {
    /* monitoring must never break the app */
  }
}
