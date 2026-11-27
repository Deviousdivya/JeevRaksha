"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useStore } from "@/components/Store";
import { usePoll } from "@/components/usePoll";
import { Btn, Card, Loading } from "@/components/ui";

interface OrgRow {
  id: string;
  name: string;
  kind: "ngo" | "vet";
}

const HOME = { ngo: "/ngo", vet: "/vet", admin: "/admin" } as const;

export default function Login() {
  const { login, session, ready } = useStore();
  const router = useRouter();
  const { data } = usePoll<{ orgs: OrgRow[] }>("/api/auth/orgs", 60_000);
  const [orgId, setOrgId] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (ready && session) router.replace(HOME[session.role]);
  }, [ready, session, router]);

  if (!ready) return <Loading />;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    const err = await login(orgId, code);
    setBusy(false);
    if (err) setError(err);
  }

  return (
    <div className="mx-auto max-w-md">
      <Card>
        <h1 className="text-2xl font-bold">Staff sign in</h1>
        <p className="mb-4 mt-1 text-sm text-slate-600">For verified NGOs, veterinarians and the administrator. Citizens do not need an account - they use the public report site.</p>
        <form onSubmit={submit} className="space-y-3">
          <div>
            <label htmlFor="org">Organisation</label>
            <select id="org" value={orgId} onChange={(e) => setOrgId(e.target.value)} required>
              <option value="">Select…</option>
              <option value="admin">Administrator (Animal Welfare Board)</option>
              <optgroup label="NGOs / rescue teams">{data?.orgs.filter((o) => o.kind === "ngo").map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</optgroup>
              <optgroup label="Veterinarians">{data?.orgs.filter((o) => o.kind === "vet").map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</optgroup>
            </select>
          </div>
          <div>
            <label htmlFor="code">Access code</label>
            <input id="code" type="password" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="current-password" required />
          </div>
          {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm font-medium text-red-700">{error}</p>}
          <Btn type="submit" disabled={busy || !orgId || !code}>{busy ? "Signing in…" : "Sign in"}</Btn>
        </form>
        <p className="mt-4 text-xs text-slate-500">Lost your code? The administrator can issue a new one from the Admin dashboard.</p>
      </Card>
    </div>
  );
}
