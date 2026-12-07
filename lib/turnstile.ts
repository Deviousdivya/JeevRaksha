/**
 * Optional bot protection for the public report form (Cloudflare Turnstile; hCaptcha-compatible API shape).
 * Inert until TURNSTILE_SECRET (server) and NEXT_PUBLIC_TURNSTILE_SITE_KEY (browser) are both set.
 */
export const turnstileEnabled = () => !!process.env.TURNSTILE_SECRET;

export async function verifyTurnstile(token: unknown, ip: string): Promise<boolean> {
  if (!turnstileEnabled()) return true;
  if (typeof token !== "string" || token.length < 10 || token.length > 4000) return false;
  try {
    const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ secret: process.env.TURNSTILE_SECRET!, response: token, remoteip: ip }),
      signal: AbortSignal.timeout(5000),
    });
    return ((await r.json()) as { success?: boolean }).success === true;
  } catch {
    return false; // fail closed: a verification outage must not open the form to bots
  }
}
