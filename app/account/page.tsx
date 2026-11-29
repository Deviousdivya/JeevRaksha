"use client";
import { KeyRound, UserCircle } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/components/Store";
import { Alert, Badge, Btn, Card, Loading, PageHeader } from "@/components/ui";

export default function Account() {
  const { session, ready, state } = useStore();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [msg, setMsg] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  if (!ready) return <Loading />;
  if (!session) {
    return (
      <Card className="mx-auto max-w-md text-center">
        <p className="mb-3">Please sign in to manage your account.</p>
        <Link href="/login" className="font-semibold text-leaf-700 underline">Go to sign in</Link>
      </Card>
    );
  }
  const org = state.orgs.find((o) => o.id === session.orgId);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    if (next !== confirm) return setMsg({ tone: "error", text: "The new passwords do not match." });
    setBusy(true);
    try {
      const r = await fetch("/api/auth/password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ current, next }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok) {
        setMsg({ tone: "success", text: "Password updated." });
        setCurrent("");
        setNext("");
        setConfirm("");
      } else setMsg({ tone: "error", text: j.error ?? "Could not update the password" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Account settings" subtitle="Your sign-in details and security" icon={UserCircle} />
      <div className="space-y-6">
        <Card>
          <h2 className="mb-3 font-bold">Profile</h2>
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[140px_1fr]">
            <dt className="text-ink-500">Name</dt><dd className="font-medium">{session.name}</dd>
            <dt className="text-ink-500">Email</dt><dd className="font-medium">{session.email}</dd>
            <dt className="text-ink-500">Role</dt><dd><Badge tone="green">{session.role === "ngo" ? "NGO" : session.role === "vet" ? "Veterinarian" : "Administrator"}</Badge></dd>
            {org && (<><dt className="text-ink-500">Registration</dt><dd className="font-medium">{org.registration || "-"}</dd></>)}
          </dl>
        </Card>
        <Card>
          <h2 className="mb-4 flex items-center gap-2 font-bold"><KeyRound className="h-4 w-4" /> Change password</h2>
          <form onSubmit={submit} className="space-y-4">
            <div><label htmlFor="cur">Current password</label><input id="cur" type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required /></div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div><label htmlFor="nw">New password</label><input id="nw" type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" minLength={10} required /></div>
              <div><label htmlFor="cf">Confirm new password</label><input id="cf" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required /></div>
            </div>
            <p className="text-xs text-ink-500">At least 10 characters, with letters and numbers.</p>
            {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
            <Btn type="submit" disabled={busy}>{busy ? "Saving…" : "Update password"}</Btn>
          </form>
        </Card>
      </div>
    </div>
  );
}
