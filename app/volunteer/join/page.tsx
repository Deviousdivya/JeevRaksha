"use client";
import { CheckCircle2, HeartHandshake, MapPin, ShieldAlert, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import Map from "@/components/Map";
import PlaceSearch from "@/components/PlaceSearch";
import { useStore } from "@/components/Store";
import { Alert, Btn, Card, Loading } from "@/components/ui";
import { HOME } from "@/lib/routes";
import { INDIA_CENTER } from "@/lib/seed";

const SPECIES = ["dog", "cat", "bird", "other"];

const PLEDGE = [
  "I will put my own safety first and will never touch an aggressive, venomous or wild animal.",
  "I will not move a seriously injured animal unless it is in immediate danger (for example, in traffic), and I will call a vet or rescue helpline for serious injuries.",
  "I will keep the reporter's details confidential and use the in-app chat to coordinate.",
  "I will report honestly what I did and release the case if I cannot continue, so others can help.",
];

export default function VolunteerJoin() {
  const { register, session, ready } = useStore();
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [pos, setPos] = useState<{ lat: number; lng: number } | null>(null);
  const [radius, setRadius] = useState(10);
  const [species, setSpecies] = useState<string[]>(["dog", "cat", "bird", "other"]);
  const [vehicle, setVehicle] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [pledge, setPledge] = useState(false);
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
    if (!pos) return problem("Pin where you usually are on the map, so we only alert you about animals near you.");
    if (species.length === 0) return problem("Pick at least one kind of animal you are comfortable helping.");
    if (password !== confirm) return problem("The two passwords do not match.");
    if (!pledge) return problem("Please accept the safety pledge.");
    setBusy(true);
    const err = await register({ kind: "volunteer", name, email, phone, address, lat: pos.lat, lng: pos.lng, radiusKm: radius, species, hasVehicle: vehicle, pledge: true, password });
    setBusy(false);
    if (err) problem(err);
  }

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-8 max-w-2xl">
        <span className="eyebrow"><HeartHandshake className="h-3.5 w-3.5" /> Community volunteers</span>
        <h1 className="mt-3 text-3xl font-extrabold sm:text-4xl">Be the help that arrives</h1>
        <p className="mt-2 text-ink-500">
          When an animal needs help and no NGO can respond in time, nearby volunteers like you are alerted. You choose how far you will travel and what you are comfortable with. Sign-up takes a minute and you can start right away.
        </p>
      </div>

      <div className="grid items-start gap-8 lg:grid-cols-[1fr_320px]">
        <form onSubmit={submit} className="space-y-6">
          <Card className="!p-6">
            <h2 className="mb-4 text-lg font-bold">About you</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2"><label htmlFor="vn">Your name *</label><input id="vn" value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} autoComplete="name" /></div>
              <div><label htmlFor="ve">Email *</label><input id="ve" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" /></div>
              <div><label htmlFor="vp">Phone *</label><input id="vp" value={phone} onChange={(e) => setPhone(e.target.value)} required inputMode="tel" maxLength={20} autoComplete="tel" /></div>
            </div>
          </Card>

          <Card className="!p-6">
            <h2 className="mb-1 text-lg font-bold">Where you can help</h2>
            <p className="mb-4 text-xs text-ink-500">Your exact position is never shown to anyone. It is only used to alert you about animals within your range.</p>
            <div className="space-y-3">
              <PlaceSearch near={pos ?? undefined} placeholder="Search your area…" onSelect={(p) => setPos({ lat: p.lat, lng: p.lng })} />
              <Map center={pos ? [pos.lat, pos.lng] : INDIA_CENTER} zoom={pos ? 13 : 4} height={260} pick={pos} onPick={(lat, lng) => setPos({ lat, lng })} />
              <div className="flex items-start gap-2 text-sm"><MapPin className={`mt-0.5 h-4 w-4 shrink-0 ${pos ? "text-leaf-700" : "text-slate-400"}`} /><span className={pos ? "text-xs text-ink-700" : "text-ink-500"}>{pos ? address || "Location set" : "Search or tap the map to set where you usually are."}</span></div>
              <div>
                <label htmlFor="vr">How far will you travel? <b className="text-leaf-700">{radius} km</b></label>
                <input id="vr" type="range" min={1} max={40} value={radius} onChange={(e) => setRadius(Number(e.target.value))} className="!w-full !p-0 accent-[#157c52]" />
              </div>
            </div>
          </Card>

          <Card className="!p-6">
            <h2 className="mb-1 text-lg font-bold">What you are comfortable with</h2>
            <p className="mb-3 text-xs text-ink-500">Large animals, wildlife and snakes are only offered to volunteers an administrator has verified, for everyone&apos;s safety.</p>
            <div className="flex flex-wrap gap-2">
              {SPECIES.map((s) => (
                <button key={s} type="button" aria-pressed={species.includes(s)} onClick={() => setSpecies((c) => (c.includes(s) ? c.filter((x) => x !== s) : [...c, s]))} className={`rounded-full border px-3.5 py-1.5 text-sm font-medium capitalize transition ${species.includes(s) ? "border-leaf-500 bg-leaf-600 text-white" : "border-slate-300 bg-white text-ink-700 hover:bg-slate-50"}`}>{s}</button>
              ))}
            </div>
            <label className="!mb-0 mt-4 flex cursor-pointer items-center gap-3 rounded-xl bg-slate-50 p-3 text-sm font-normal"><input type="checkbox" checked={vehicle} onChange={(e) => setVehicle(e.target.checked)} /> I have a vehicle and can transport a small animal to a vet</label>
          </Card>

          <Card className="!p-6">
            <h2 className="mb-4 text-lg font-bold">Create your login</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div><label htmlFor="vpw">Password *</label><input id="vpw" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={10} autoComplete="new-password" /><p className="mt-1 text-xs text-ink-500">At least 10 characters, letters and numbers.</p></div>
              <div><label htmlFor="vpw2">Confirm password *</label><input id="vpw2" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required autoComplete="new-password" /></div>
            </div>
            <div className="mt-5 rounded-2xl border border-amber-300 bg-amber-50 p-4">
              <div className="mb-2 flex items-center gap-2 font-bold text-amber-900"><ShieldAlert className="h-4 w-4" /> Volunteer safety pledge</div>
              <ul className="space-y-1.5 text-sm text-amber-900">{PLEDGE.map((p) => <li key={p} className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />{p}</li>)}</ul>
              <label className="!mb-0 mt-3 flex cursor-pointer items-start gap-3 text-sm font-semibold text-amber-950"><input type="checkbox" className="mt-0.5" checked={pledge} onChange={(e) => setPledge(e.target.checked)} /> I understand and accept this pledge</label>
            </div>
            <div ref={errRef}>{error && <div className="mt-4"><Alert tone="error">{error}</Alert></div>}</div>
            <div className="mt-5 flex flex-wrap items-center gap-4">
              <Btn type="submit" size="lg" disabled={busy}><HeartHandshake className="h-4 w-4" /> {busy ? "Creating account…" : "Become a volunteer"}</Btn>
              <span className="text-sm text-ink-500">Already registered? <Link href="/login" className="font-semibold text-leaf-700 hover:underline">Sign in</Link></span>
            </div>
          </Card>
        </form>

        <aside className="space-y-4 lg:sticky lg:top-24">
          <Card>
            <h3 className="mb-3 font-bold">How it works</h3>
            <ol className="space-y-3 text-sm">
              {[
                ["You get an alert", "Only when no NGO can respond and an animal is within your range."],
                ["You claim it", "First volunteer to claim it gets it. Tap “on my way” and share your live location."],
                ["You help safely", "Check on the animal, stay with it, or take a small animal to a vet. Update the reporter in the private chat."],
              ].map(([t, b], i) => (
                <li key={t} className="flex gap-3"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-leaf-100 text-xs font-bold text-leaf-700">{i + 1}</span><span><span className="block font-semibold">{t}</span><span className="text-xs text-ink-500">{b}</span></span></li>
              ))}
            </ol>
          </Card>
          <Alert tone="info"><span className="flex items-start gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" /> You never see the reporter&apos;s phone number and they never see yours. You can pause alerts any time.</span></Alert>
        </aside>
      </div>
    </div>
  );
}
