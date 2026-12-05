"use client";
import { Building2, CheckCircle2, ClipboardCheck, MapPin, Send, ShieldCheck, Stethoscope, UserPlus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import Map from "@/components/Map";
import PlaceSearch from "@/components/PlaceSearch";
import { useStore } from "@/components/Store";
import TagInput from "@/components/TagInput";
import { Alert, Btn, Card, Loading } from "@/components/ui";
import { HOME } from "@/lib/routes";
import { INDIA_CENTER } from "@/lib/seed";

const SPECIES = ["dog", "cat", "cow", "buffalo", "horse", "bird", "monkey", "snake", "wildlife", "other"];

function Section({ n, title, sub, children }: { n: number; title: string; sub?: string; children: React.ReactNode }) {
  return (
    <Card className="!p-6">
      <div className="mb-5 flex items-center gap-3">
        <span className="grid h-8 w-8 place-items-center rounded-full bg-leaf-600 text-sm font-bold text-white">{n}</span>
        <div>
          <h2 className="text-lg font-bold leading-tight">{title}</h2>
          {sub && <p className="text-xs text-ink-500">{sub}</p>}
        </div>
      </div>
      {children}
    </Card>
  );
}

export default function Register() {
  const { register, session, ready } = useStore();
  const router = useRouter();
  const [kind, setKind] = useState<"ngo" | "vet">("ngo");
  const [name, setName] = useState("");
  const [registration, setRegistration] = useState("");
  const [species, setSpecies] = useState<string[]>(["dog", "cat"]);
  const [contactName, setContactName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [pos, setPos] = useState<{ lat: number; lng: number } | null>(null);
  const [rescuers, setRescuers] = useState<string[]>([]);
  const [vehicles, setVehicles] = useState<string[]>([]);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const addressTouched = useRef(false);
  const errRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (ready && session) router.replace(HOME[session.role]);
  }, [ready, session, router]);

  useEffect(() => {
    if (!pos) return;
    const ctl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/geo/reverse?at=${pos.lat.toFixed(5)},${pos.lng.toFixed(5)}`, { signal: ctl.signal });
        const d = (await r.json()) as { place: { label: string } | null };
        if (d.place && !addressTouched.current) setAddress(d.place.label);
      } catch {
        /* optional */
      }
    }, 300);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [pos]);

  if (!ready) return <Loading />;

  function problem(m: string) {
    setError(m);
    requestAnimationFrame(() => errRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!pos) return problem("Pin your base location on the map so we can match nearby cases to you.");
    if (password !== confirm) return problem("The two passwords do not match.");
    setBusy(true);
    const err = await register({ kind, name, registration, contactName, email, phone, address, lat: pos.lat, lng: pos.lng, species, rescuers, vehicles, password });
    setBusy(false);
    if (err) problem(err);
  }

  const toggleSpecies = (s: string) => setSpecies((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s]));

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-8 max-w-2xl">
        <span className="eyebrow"><UserPlus className="h-3.5 w-3.5" /> Join the network</span>
        <h1 className="mt-3 text-3xl font-extrabold sm:text-4xl">Register your organisation</h1>
        <p className="mt-2 text-ink-500">Create an account for your NGO or veterinary clinic. The platform administrator reviews your registration details, and once approved you start receiving nearby cases.</p>
      </div>

      <div className="grid items-start gap-8 lg:grid-cols-[1fr_300px]">
        <form onSubmit={submit} className="space-y-6">
          <Link href="/volunteer/join" className="flex items-center gap-3 rounded-2xl border border-leaf-200 bg-leaf-50 p-4 text-sm transition hover:bg-leaf-100">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-leaf-600 text-white"><UserPlus className="h-5 w-5" /></span>
            <span><b className="block text-leaf-900">Not an organisation? Help as an individual.</b><span className="text-leaf-800">Become a community volunteer: no registration number needed, and you can start right away.</span></span>
          </Link>
          <Section n={1} title="Organisation type">
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                { v: "ngo" as const, icon: Building2, title: "Rescue NGO / team", body: "Respond to reports, rescue and transport animals" },
                { v: "vet" as const, icon: Stethoscope, title: "Veterinarian / clinic", body: "Diagnose and treat animals referred by rescuers" },
              ].map((o) => (
                <button key={o.v} type="button" onClick={() => setKind(o.v)} aria-pressed={kind === o.v} className={`flex items-start gap-3 rounded-xl border p-4 text-left transition ${kind === o.v ? "border-leaf-500 bg-leaf-50 ring-4 ring-leaf-100" : "border-slate-200 hover:border-slate-300"}`}>
                  <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg ${kind === o.v ? "bg-leaf-600 text-white" : "bg-slate-100 text-slate-600"}`}><o.icon className="h-5 w-5" /></span>
                  <span><span className="block font-semibold">{o.title}</span><span className="block text-xs text-ink-500">{o.body}</span></span>
                </button>
              ))}
            </div>
          </Section>

          <Section n={2} title="Organisation details" sub="Used by the administrator to verify you">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="org">{kind === "ngo" ? "Organisation name" : "Clinic / hospital name"} *</label>
                <input id="org" value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} autoComplete="organization" />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="reg">{kind === "ngo" ? "NGO registration number" : "Veterinary council licence number"} *</label>
                <input id="reg" value={registration} onChange={(e) => setRegistration(e.target.value)} required maxLength={60} placeholder={kind === "ngo" ? "e.g. KA/NGO/2016/0412" : "e.g. KSVC/VET/4471"} />
                <p className="mt-1 text-xs text-ink-500">The administrator checks this against official records before approving.</p>
              </div>
              {kind === "ngo" && (
                <div className="sm:col-span-2">
                  <span className="mb-1.5 block text-sm font-medium text-ink-700">Animals you can rescue</span>
                  <div className="flex flex-wrap gap-2">
                    {SPECIES.map((s) => (
                      <button key={s} type="button" onClick={() => toggleSpecies(s)} aria-pressed={species.includes(s)} className={`rounded-full border px-3.5 py-1.5 text-sm font-medium capitalize transition ${species.includes(s) ? "border-leaf-500 bg-leaf-600 text-white" : "border-slate-300 bg-white text-ink-700 hover:bg-slate-50"}`}>
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </Section>

          <Section n={3} title="Contact person">
            <div className="grid gap-4 sm:grid-cols-3">
              <div><label htmlFor="cn">Full name *</label><input id="cn" value={contactName} onChange={(e) => setContactName(e.target.value)} required maxLength={80} autoComplete="name" /></div>
              <div><label htmlFor="em">Email *</label><input id="em" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" /></div>
              <div><label htmlFor="ph">Phone *</label><input id="ph" value={phone} onChange={(e) => setPhone(e.target.value)} required inputMode="tel" maxLength={20} autoComplete="tel" /></div>
            </div>
          </Section>

          <Section n={4} title="Base location" sub="Cases are matched to the nearest verified responder, so this must be accurate">
            <div className="space-y-3">
              <PlaceSearch near={pos ?? undefined} placeholder="Search your address or area…" onSelect={(p) => { setPos({ lat: p.lat, lng: p.lng }); }} />
              <Map center={pos ? [pos.lat, pos.lng] : INDIA_CENTER} zoom={pos ? 15 : 4} height={300} pick={pos} onPick={(lat, lng) => setPos({ lat, lng })} />
              <div className="flex items-start gap-2 text-sm">
                <MapPin className={`mt-0.5 h-4 w-4 shrink-0 ${pos ? "text-leaf-700" : "text-slate-400"}`} />
                <span className={pos ? "font-mono text-xs text-ink-700" : "text-ink-500"}>{pos ? `${pos.lat.toFixed(5)}, ${pos.lng.toFixed(5)}` : "Search or tap the map to pin your base."}</span>
              </div>
              <div>
                <label htmlFor="addr">Full address *</label>
                <input id="addr" value={address} onChange={(e) => { addressTouched.current = true; setAddress(e.target.value); }} required maxLength={240} autoComplete="street-address" />
              </div>
            </div>
          </Section>

          {kind === "ngo" && (
            <Section n={5} title="Team & vehicles" sub="You assign these to cases. You can change them later in your dashboard.">
              <div className="grid gap-5 sm:grid-cols-2">
                <TagInput label="Rescuers *" values={rescuers} onChange={setRescuers} placeholder="Rescuer name" hint="Add at least one." />
                <TagInput label="Vehicles" values={vehicles} onChange={setVehicles} placeholder="e.g. Ambulance KA-01-AB-1234" />
              </div>
            </Section>
          )}

          <Section n={kind === "ngo" ? 6 : 5} title="Create your login" sub="At least 10 characters, with letters and numbers">
            <div className="grid gap-4 sm:grid-cols-2">
              <div><label htmlFor="p1">Password *</label><input id="p1" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={10} autoComplete="new-password" /></div>
              <div><label htmlFor="p2">Confirm password *</label><input id="p2" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required autoComplete="new-password" /></div>
            </div>
            <div ref={errRef}>{error && <div className="mt-4"><Alert tone="error">{error}</Alert></div>}</div>
            <div className="mt-5 flex flex-wrap items-center gap-4">
              <Btn type="submit" size="lg" disabled={busy}><Send className="h-4 w-4" /> {busy ? "Submitting…" : "Submit for verification"}</Btn>
              <span className="text-sm text-ink-500">Already registered? <Link href="/login" className="font-semibold text-leaf-700 hover:underline">Sign in</Link></span>
            </div>
          </Section>
        </form>

        <aside className="space-y-4 lg:sticky lg:top-24">
          <Card>
            <h3 className="mb-3 flex items-center gap-2 font-bold"><ClipboardCheck className="h-5 w-5 text-leaf-700" /> What happens next</h3>
            <ol className="space-y-4 text-sm">
              {[
                ["You submit this form", "Your account is created instantly, in a pending state."],
                ["Administrator reviews", "They verify your registration number and details."],
                ["You are approved", "Your organisation appears on the map and starts receiving nearby cases."],
              ].map(([t, b], i) => (
                <li key={t} className="flex gap-3">
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-leaf-100 text-xs font-bold text-leaf-700">{i + 1}</span>
                  <span><span className="block font-semibold">{t}</span><span className="text-xs text-ink-500">{b}</span></span>
                </li>
              ))}
            </ol>
          </Card>
          <Alert tone="info"><span className="flex items-start gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" /> Only approved organisations are ever alerted about cases or shown to citizens. You can sign in while pending to check your status.</span></Alert>
          <Alert tone="success"><span className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> Passwords are stored hashed. Citizens never see your contact details.</span></Alert>
        </aside>
      </div>
    </div>
  );
}
