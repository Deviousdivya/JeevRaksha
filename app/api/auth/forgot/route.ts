import { after } from "next/server";
import { rateLimit } from "@/lib/db";
import { features } from "@/lib/features";
import { clientIp, fail, json, originOf, sameOrigin } from "@/lib/http";
import { mailHtml, sendMail } from "@/lib/mailer";
import { createResetToken, findUserByEmail } from "@/lib/repo";

/**
 * Start a password reset. The response is identical whether or not the email exists (no account enumeration).
 * Needs an email provider; without one, the page tells people to ask an administrator for a temporary password.
 */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail("Cross-site request blocked", 403);
  let b: { email?: unknown };
  try {
    b = await req.json();
  } catch {
    return fail("Invalid JSON");
  }
  const email = typeof b.email === "string" ? b.email.trim().toLowerCase().slice(0, 200) : "";
  const emailEnabled = features().email;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return fail("Enter a valid email address");
  if (!(await rateLimit(`forgot:${clientIp(req)}`, 6, 60 * 60 * 1000)) || !(await rateLimit(`forgot-acct:${email}`, 3, 60 * 60 * 1000))) {
    return fail("Too many requests. Please try again later.", 429);
  }
  if (emailEnabled) {
    const user = await findUserByEmail(email);
    if (user && !user.disabled) {
      const token = await createResetToken(user.id);
      const link = `${originOf(req)}/reset?token=${encodeURIComponent(token)}`;
      after(async () => {
        await sendMail({
          to: user.email,
          subject: "Reset your JeevRaksha password",
          text: `Use this link within 1 hour to set a new password: ${link}\nIf you did not ask for this, ignore this email.`,
          html: mailHtml("Reset your password", ["Use the button below within 1 hour to choose a new password.", "If you did not ask for this, you can safely ignore this email."], { label: "Choose a new password", url: link }),
        });
      });
    }
  }
  return json({ ok: true, emailEnabled });
}
