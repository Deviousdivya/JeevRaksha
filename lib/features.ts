/** Which optional integrations are configured. Everything degrades gracefully when one is missing. */
export function features() {
  return {
    email: !!process.env.RESEND_API_KEY && !!process.env.MAIL_FROM,
    ai: !!process.env.ANTHROPIC_API_KEY,
    retentionDays: Math.max(7, Number(process.env.RETENTION_DAYS ?? 30) || 30),
  };
}
