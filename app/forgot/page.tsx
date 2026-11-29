"use client";
import { MailCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Alert, Btn, Card } from "@/components/ui";

export default function Forgot() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState<{ emailEnabled: boolean } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const r = await fetch("/api/auth/forgot", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setError(j.error ?? "Something went wrong");
      else setSent({ emailEnabled: !!j.emailEnabled });
    } catch {
      setError("Could not reach the server. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-md">
      <Card className="!p-7">
        {sent ? (
          <div className="text-center">
            <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-leaf-100 text-leaf-700"><MailCheck className="h-7 w-7" /></span>
            <h1 className="mt-4 text-2xl font-extrabold">{sent.emailEnabled ? "Check your email" : "Ask your administrator"}</h1>
            <p className="mt-2 text-sm text-ink-500">
              {sent.emailEnabled
                ? "If an account exists for that address, we have sent a link to reset your password. It works once and expires in 1 hour."
                : "Automatic email is not set up on this platform yet. Please ask your platform administrator to issue you a temporary password."}
            </p>
            <Link href="/login" className="mt-5 inline-block font-semibold text-leaf-700 hover:underline">Back to sign in</Link>
          </div>
        ) : (
          <>
            <h1 className="text-2xl font-extrabold">Forgot your password?</h1>
            <p className="mb-5 mt-1 text-sm text-ink-500">Enter your account email and we&apos;ll send you a reset link.</p>
            <form onSubmit={submit} className="space-y-4">
              <div><label htmlFor="fe">Email</label><input id="fe" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" /></div>
              {error && <Alert tone="error">{error}</Alert>}
              <Btn type="submit" size="lg" className="w-full" disabled={busy || !email}>{busy ? "Sending…" : "Send reset link"}</Btn>
            </form>
            <p className="mt-5 text-center text-sm"><Link href="/login" className="font-semibold text-leaf-700 hover:underline">Back to sign in</Link></p>
          </>
        )}
      </Card>
    </div>
  );
}
