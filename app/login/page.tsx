"use client";
import { ArrowRight, Building2, Eye, EyeOff, FlaskConical, LogIn, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LogoMark } from "@/components/Logo";
import { useStore } from "@/components/Store";
import { usePoll } from "@/components/usePoll";
import { Alert, Btn, Card, Loading } from "@/components/ui";

interface DemoInfo {
  active: boolean;
  password?: string;
  accounts: { name: string; kind: "ngo" | "vet"; email: string; verified: boolean }[];
}

const HOME = { ngo: "/ngo", vet: "/vet", admin: "/admin" } as const;

export default function Login() {
  const { login, session, ready } = useStore();
  const router = useRouter();
  const { data: demo } = usePoll<DemoInfo>("/api/auth/demo", 120_000);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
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
    const err = await login(email, password);
    setBusy(false);
    if (err) setError(err);
  }

  return (
    <div className="mx-auto grid max-w-5xl gap-8 lg:grid-cols-[1fr_1.05fr]">
      <div className="hidden flex-col justify-between rounded-3xl bg-gradient-to-br from-leaf-700 via-leaf-800 to-leaf-900 p-10 text-white shadow-lift lg:flex">
        <div>
          <LogoMark size={44} />
          <h1 className="mt-8 text-3xl font-extrabold leading-tight">Rescue console</h1>
          <p className="mt-3 text-leaf-100">The coordination workspace for verified NGOs, veterinarians and the government animal-welfare authority.</p>
        </div>
        <ul className="space-y-4 text-sm text-leaf-50">
          {[
            [Building2, "Receive nearby cases with routes and ETA"],
            [ShieldCheck, "Verified organisations only, with a full audit trail"],
            [ArrowRight, "Track every animal from report to recovery"],
          ].map(([I, t]) => {
            const Icon = I as typeof Building2;
            return (
              <li key={String(t)} className="flex items-center gap-3">
                <span className="grid h-9 w-9 place-items-center rounded-lg bg-white/15"><Icon className="h-4 w-4" /></span>
                {String(t)}
              </li>
            );
          })}
        </ul>
      </div>

      <div className="space-y-5">
        <Card className="!p-7">
          <h2 className="text-2xl font-extrabold">Sign in</h2>
          <p className="mb-5 mt-1 text-sm text-ink-500">Use the email and password for your organisation account.</p>
          <form onSubmit={submit} className="space-y-4">
            <div>
              <label htmlFor="email">Email</label>
              <input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required placeholder="you@organisation.org" />
            </div>
            <div>
              <label htmlFor="pw">Password</label>
              <div className="relative">
                <input id="pw" type={show ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required className="!pr-11" />
                <button type="button" onClick={() => setShow(!show)} aria-label={show ? "Hide password" : "Show password"} className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-slate-400 hover:bg-slate-100">
                  {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            {error && <Alert tone="error">{error}</Alert>}
            <Btn type="submit" size="lg" disabled={busy || !email || !password} className="w-full">
              <LogIn className="h-4 w-4" /> {busy ? "Signing in…" : "Sign in"}
            </Btn>
          </form>
          <p className="mt-5 text-center text-sm text-ink-500">
            New organisation? <Link href="/register" className="font-semibold text-leaf-700 hover:underline">Register for access</Link>
          </p>
          <p className="mt-2 text-center text-sm"><Link href="/forgot" className="font-medium text-ink-500 hover:text-leaf-700 hover:underline">Forgot your password?</Link></p>
        </Card>

        {demo?.active && (
          <Card className="!p-5">
            <div className="flex items-center gap-2 font-bold"><FlaskConical className="h-4 w-4 text-paw-600" /> Try the sample network</div>
            <p className="mb-3 mt-1 text-xs text-ink-500">Demo organisations in Bengaluru with sample cases. Pick one to fill the form (password: <span className="font-mono font-semibold">{demo.password}</span>).</p>
            <div className="grid max-h-56 gap-1.5 overflow-auto pr-1 sm:grid-cols-2">
              {demo.accounts.map((a) => (
                <button
                  key={a.email}
                  type="button"
                  onClick={() => { setEmail(a.email); setPassword(demo.password ?? ""); setError(""); }}
                  className="rounded-xl border border-slate-200 p-2.5 text-left text-sm hover:border-leaf-400 hover:bg-leaf-50"
                >
                  <div className="truncate font-semibold">{a.name}</div>
                  <div className="text-xs text-ink-500">{a.kind === "ngo" ? "NGO" : "Veterinarian"}{a.verified ? "" : " · awaiting approval"}</div>
                </button>
              ))}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
