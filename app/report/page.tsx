"use client";
import { AlertOctagon, Baby, Check, ClipboardCopy, Crosshair, HelpCircle, ImagePlus, Link2, Lock, MapPin, PawPrint, Send, ShieldAlert, Stethoscope, Thermometer, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import Map from "@/components/Map";
import PlaceSearch from "@/components/PlaceSearch";
import { Alert, Btn, Card, PriorityBadge } from "@/components/ui";
import { CITY_CENTER } from "@/lib/seed";
import type { IncidentType, Priority } from "@/lib/types";

const SPECIES = ["dog", "cat", "cow", "buffalo", "horse", "bird", "monkey", "snake", "wildlife", "other"];
const TYPES: { v: IncidentType; label: string; hint: string; icon: typeof Lock }[] = [
  { v: "injured", label: "Injured", hint: "Wound, limp, hit by vehicle", icon: AlertOctagon },
  { v: "trapped", label: "Trapped", hint: "Stuck in a drain, well, net", icon: Lock },
  { v: "sick", label: "Sick / weak", hint: "Not eating, shivering, fits", icon: Thermometer },
  { v: "attacked", label: "Attacked / abused", hint: "Bitten, beaten, cruelty", icon: ShieldAlert },
  { v: "abandoned", label: "Abandoned", hint: "Orphaned young, left behind", icon: Baby },
  { v: "other", label: "Something else", hint: "Anything that needs help", icon: HelpCircle },
];

interface Preview {
  priority: Priority;
  score: number;
  reasons: string[];
  advice: string[];
  slaMinutes: number;
}

/** Downscale a photo in the browser so it is cheap to store and upload. */
async function shrink(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 800 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.6);
}

function StepTitle({ n, children, sub }: { n: number; children: React.ReactNode; sub?: string }) {
  return (
    <div className="mb-4 flex items-center gap-3">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-leaf-600 text-sm font-bold text-white">{n}</span>
      <div>
        <h2 className="text-lg font-bold leading-tight">{children}</h2>
        {sub && <p className="text-xs text-ink-500">{sub}</p>}
      </div>
    </div>
  );
}

export default function Report() {
  const [species, setSpecies] = useState("dog");
  const [type, setType] = useState<IncidentType>("injured");
  const [description, setDescription] = useState("");
  const [landmark, setLandmark] = useState("");
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [photo, setPhoto] = useState<string>();
  const [pos, setPos] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsMsg, setGpsMsg] = useState("");
  const [locating, setLocating] = useState(false);
  const [accuracy, setAccuracy] = useState<{ lat: number; lng: number; meters: number } | null>(null);
  const [address, setAddress] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [ack, setAck] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ id: string; preview: Preview | null } | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const landmarkTouched = useRef(false);
  const errRef = useRef<HTMLDivElement>(null);

  // Live triage preview from the server API (debounced).
  useEffect(() => {
    if (description.trim().length < 8) return setPreview(null);
    const t = setTimeout(async () => {
      try {
        const r = await fetch("/api/triage", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type, species, description }) });
        if (r.ok) setPreview(await r.json());
      } catch {
        /* preview is optional */
      }
    }, 400);
    return () => clearTimeout(t);
  }, [type, species, description]);

  // Reverse-geocode the pin into a street address and pre-fill the landmark field.
  useEffect(() => {
    if (!pos) return;
    const ctl = new AbortController();
    setAddress("");
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/geo/reverse?at=${pos.lat.toFixed(5)},${pos.lng.toFixed(5)}`, { signal: ctl.signal });
        if (!r.ok) return;
        const d = (await r.json()) as { place: { label: string; short: string } | null };
        if (!d.place) return;
        setAddress(d.place.label);
        if (!landmarkTouched.current) setLandmark(d.place.short);
      } catch {
        /* the address is a convenience; the coordinates are what matter */
      }
    }, 300);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [pos]);

  function locate() {
    if (!navigator.geolocation) return setGpsMsg("Your browser does not support location. Search for an address instead.");
    setLocating(true);
    setGpsMsg("Finding your location…");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLocating(false);
        setPos({ lat: p.coords.latitude, lng: p.coords.longitude });
        setAccuracy({ lat: p.coords.latitude, lng: p.coords.longitude, meters: p.coords.accuracy });
        setGpsMsg(`Location found (accurate to about ${Math.round(p.coords.accuracy)} m). Drag the pin if it is slightly off.`);
      },
      () => {
        setLocating(false);
        setGpsMsg("Could not get your location. Allow location access, or search for the address instead.");
      },
      { enableHighAccuracy: true, timeout: 12000 },
    );
  }

  function problem(msg: string) {
    setError(msg);
    requestAnimationFrame(() => errRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!pos) return problem("Tell us where the animal is: search for an address, use your current location, or tap the map.");
    if (description.trim().length < 5) return problem("Please describe what you see (a few words is enough).");
    if (!/^[0-9+\-\s()]{6,20}$/.test(contact.trim())) return problem("Please enter a valid phone number so the rescuer can reach you.");
    if (!ack) return problem("Please confirm the safety notice.");
    setBusy(true);
    try {
      const r = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ species, type, description, photo, lat: pos.lat, lng: pos.lng, landmark, name, contact: contact.trim(), safetyAck: true }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return problem(`${j.error ?? "Could not send the report. Please try again."} (code ${r.status})`);
      setDone({ id: j.id, preview });
    } catch {
      problem("Could not reach the server. Please check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="mx-auto max-w-xl">
        <Card className="!p-8 text-center">
          <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-leaf-100 text-leaf-700"><Check className="h-8 w-8" /></span>
          <h1 className="mt-4 text-2xl font-extrabold sm:text-3xl">Report received</h1>
          <p className="mt-2 text-ink-500">Your report was triaged and sent to the nearest verified rescuer. Keep your phone nearby: they may call for directions.</p>
          <div className="mt-6 rounded-2xl border border-leaf-200 bg-leaf-50 p-4">
            <div className="text-xs font-semibold uppercase tracking-wide text-leaf-700">Your case ID</div>
            <div className="mt-1 font-mono text-3xl font-black tracking-wider text-leaf-800">{done.id}</div>
            <button
              onClick={() => navigator.clipboard?.writeText(done.id).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); })}
              className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-leaf-700 hover:underline"
            >
              <ClipboardCopy className="h-4 w-4" /> {copied ? "Copied!" : "Copy ID"}
            </button>
            <p className="mt-1 text-xs text-ink-500">Save this ID to check progress at any time.</p>
          </div>
          {done.preview && (
            <div className="mt-5 rounded-2xl bg-slate-50 p-4 text-left text-sm">
              <div className="mb-2 flex flex-wrap items-center gap-2 font-semibold">
                <PriorityBadge p={done.preview.priority} /> Responders are asked to accept within {done.preview.slaMinutes} min
              </div>
              <ul className="list-disc space-y-1 pl-5 text-ink-700">{done.preview.advice.map((a) => <li key={a}>{a}</li>)}</ul>
            </div>
          )}
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <Link href={`/track/${done.id}`} className="inline-flex items-center gap-2 rounded-xl bg-leaf-600 px-5 py-3 font-semibold text-white shadow-sm hover:bg-leaf-700"><Link2 className="h-4 w-4" /> Track this case live</Link>
            <Link href="/" className="rounded-xl border border-slate-300 bg-white px-5 py-3 font-semibold hover:bg-slate-50">Back to home</Link>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-3xl font-extrabold">Report an animal in need</h1>
        <p className="mt-1 text-ink-500">It takes under a minute. The nearest verified rescuer is alerted straight away.</p>
      </div>
      <div className="mb-6">
        <Alert tone="warn">Stay at a safe distance. Do not touch injured, frightened or aggressive animals, and never enter water, traffic, wells or burning areas to help. Trained rescuers are on the way.</Alert>
      </div>

      <form onSubmit={submit} className="grid items-start gap-6 lg:grid-cols-[1.1fr_1fr]">
        <div className="space-y-6">
          <Card>
            <StepTitle n={1} sub="Pick the closest match">What happened?</StepTitle>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {TYPES.map((t) => {
                const on = type === t.v;
                return (
                  <button
                    key={t.v}
                    type="button"
                    onClick={() => setType(t.v)}
                    aria-pressed={on}
                    className={`flex items-center gap-3 rounded-xl border p-3 text-left transition ${on ? "border-leaf-500 bg-leaf-50 ring-4 ring-leaf-100" : "border-slate-200 bg-white hover:border-slate-300"}`}
                  >
                    <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${on ? "bg-leaf-600 text-white" : "bg-slate-100 text-slate-600"}`}><t.icon className="h-[18px] w-[18px]" /></span>
                    <span><span className="block text-sm font-semibold">{t.label}</span><span className="block text-xs text-ink-500">{t.hint}</span></span>
                  </button>
                );
              })}
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-[180px_1fr]">
              <div>
                <label htmlFor="species">Animal</label>
                <select id="species" value={species} onChange={(e) => setSpecies(e.target.value)}>
                  {SPECIES.map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="desc">What do you see?</label>
                <textarea id="desc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Dog hit by a car, bleeding from the back leg and can't stand up" maxLength={1000} />
              </div>
            </div>
            <div className="mt-4">
              <span className="mb-1.5 block text-sm font-medium text-ink-700">Photo <span className="font-normal text-slate-400">(optional, helps rescuers prepare)</span></span>
              {photo ? (
                <div className="relative inline-block">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={photo} alt="Uploaded animal" className="h-32 rounded-xl border border-slate-200 object-cover" />
                  <button type="button" aria-label="Remove photo" onClick={() => setPhoto(undefined)} className="absolute -right-2 -top-2 grid h-6 w-6 place-items-center rounded-full bg-ink-900 text-white shadow"><X className="h-3.5 w-3.5" /></button>
                </div>
              ) : (
                <label htmlFor="photo" className="!mb-0 flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-sm font-medium text-ink-500 hover:bg-slate-100">
                  <ImagePlus className="h-5 w-5" /> Add a photo
                  <input id="photo" type="file" accept="image/*" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { try { setPhoto(await shrink(f)); } catch { problem("Could not read that image."); } } }} />
                </label>
              )}
            </div>
          </Card>

          <Card>
            <StepTitle n={3} sub="Only the assigned rescuer sees your number">Your contact details</StepTitle>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="nm">Your name <span className="font-normal text-slate-400">(optional)</span></label>
                <input id="nm" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="name" />
              </div>
              <div>
                <label htmlFor="ct">Phone number *</label>
                <input id="ct" value={contact} onChange={(e) => setContact(e.target.value)} inputMode="tel" maxLength={20} autoComplete="tel" placeholder="+91 98765 43210" />
              </div>
            </div>
            <label className="!mb-0 mt-4 flex cursor-pointer items-start gap-3 rounded-xl bg-slate-50 p-3 text-sm font-normal">
              <input type="checkbox" className="mt-0.5" checked={ack} onChange={(e) => setAck(e.target.checked)} />
              <span>I will keep a safe distance and will not attempt a dangerous rescue myself.</span>
            </label>
            <div ref={errRef}>{error && <div className="mt-4"><Alert tone="error">{error}</Alert></div>}</div>
            <div className="mt-5">
              <Btn type="submit" variant="accent" size="lg" disabled={busy} className="w-full sm:w-auto">
                <Send className="h-4 w-4" /> {busy ? "Sending report…" : "Send report"}
              </Btn>
            </div>
          </Card>
        </div>

        <div className="space-y-6 lg:sticky lg:top-24">
          <Card className="space-y-3">
            <StepTitle n={2} sub="Search, use GPS, or tap the map">Where is the animal?</StepTitle>
            <PlaceSearch
              near={pos ?? undefined}
              onSelect={(p) => { setPos({ lat: p.lat, lng: p.lng }); setAccuracy(null); setGpsMsg("Location set from search. Drag the pin to fine-tune."); }}
            />
            <div className="flex flex-wrap items-center gap-3">
              <Btn variant="soft" size="sm" onClick={locate} disabled={locating}><Crosshair className="h-4 w-4" /> {locating ? "Locating…" : "Use my current location"}</Btn>
              <span className="text-xs text-ink-500">{gpsMsg}</span>
            </div>
            <Map
              center={pos ? [pos.lat, pos.lng] : CITY_CENTER}
              zoom={pos ? 16 : 11}
              height={320}
              pick={pos}
              accuracy={accuracy}
              onPick={(lat, lng) => { setPos({ lat, lng }); setAccuracy(null); setGpsMsg("Pin placed on the map."); }}
            />
            {pos ? (
              <div className="flex items-start gap-2.5 rounded-xl bg-leaf-50 p-3">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-leaf-700" />
                <div className="min-w-0 text-sm">
                  <div className="font-semibold text-leaf-800">{address || "Finding the address…"}</div>
                  <div className="font-mono text-xs text-ink-500">{pos.lat.toFixed(5)}, {pos.lng.toFixed(5)}</div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-ink-500">Tap the map to drop a pin on the exact spot.</p>
            )}
            <div>
              <label htmlFor="lm">Landmark / directions <span className="font-normal text-slate-400">(helps the rescuer find it)</span></label>
              <input id="lm" value={landmark} onChange={(e) => { landmarkTouched.current = true; setLandmark(e.target.value); }} placeholder="Near the bus stop, behind the temple…" maxLength={160} />
            </div>
          </Card>

          <Card>
            <div className="mb-3 flex items-center gap-2 font-bold"><Stethoscope className="h-5 w-5 text-leaf-700" /> Live triage</div>
            {!preview ? (
              <p className="text-sm text-ink-500">Describe the situation and we&apos;ll show how urgent it looks.</p>
            ) : (
              <div>
                <div className="flex items-center gap-2"><PriorityBadge p={preview.priority} /><span className="text-sm text-ink-500">urgency score {preview.score}/100</span></div>
                <ul className="mt-3 space-y-1.5 text-sm text-ink-700">{preview.reasons.map((r) => <li key={r} className="flex gap-2"><PawPrint className="mt-0.5 h-3.5 w-3.5 shrink-0 text-leaf-600" />{r}</li>)}</ul>
              </div>
            )}
          </Card>
        </div>
      </form>
    </div>
  );
}
