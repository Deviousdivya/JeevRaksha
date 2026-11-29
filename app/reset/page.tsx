"use client";
import { CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Alert, Btn, Card, Loading } from "@/components/ui";

function ResetInner() {
  const token = useSearchParams().get("token") ?? "";
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (pw !== confirm) return setError("The two passwords do not match.");
    setBusy(true);
    try {
      const r = await fetch("/api/auth/reset", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, password: pw }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok) setDone(true);
      else setError(j.error ?? "Could not reset the password");
    } catch {
      setError("Could not reach the server. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-md">
      <Card className="!p-7">
        {done ? (
          <div className="text-center">
            <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-leaf-100 text-leaf-700"><CheckCircle2 className="h-7 w-7" /></span>
            <h1 className="mt-4 text-2xl font-extrabold">Password updated</h1>
            <p className="mt-2 text-sm text-ink-500">All other sessions were signed out. You can sign in with your new password.</p>
            <Link href="/login" className="mt-5 inline-block rounded-xl bg-leaf-600 px-5 py-3 font-semibold text-white hover:bg-leaf-700">Sign in</Link>
          </div>
        ) : (
          <>
            <h1 className="text-2xl font-extrabold">Choose a new password</h1>
            <p className="mb-5 mt-1 text-sm text-ink-500">At least 10 characters, with letters and numbers.</p>
            <form onSubmit={submit} className="space-y-4">
              <div><label htmlFor="n1">New password</label><input id="n1" type="password" value={pw} onChange={(e) => setPw(e.target.value)} required minLength={10} autoComplete="new-password" /></div>
              <div><label htmlFor="n2">Confirm password</label><input id="n2" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required autoComplete="new-password" /></div>
              {!token && <Alert tone="error">This page needs the link from your reset email.</Alert>}
              {error && <Alert tone="error">{error}</Alert>}
              <Btn type="submit" size="lg" className="w-full" disabled={busy || !token || !pw}>{busy ? "Saving…" : "Set new password"}</Btn>
            </form>
          </>
        )}
      </Card>
    </div>
  );
}

export default function Reset() {
  return (
    <Suspense fallback={<Loading />}>
      <ResetInner />
    </Suspense>
  );
}
