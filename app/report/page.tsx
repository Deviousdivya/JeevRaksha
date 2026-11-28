"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import Map from "@/components/Map";
import PlaceSearch from "@/components/PlaceSearch";
import { Btn, Card, PriorityBadge } from "@/components/ui";
import { CITY_CENTER } from "@/lib/seed";
import type { IncidentType, Priority } from "@/lib/types";

const SPECIES = ["dog", "cat", "cow", "buffalo", "horse", "bird", "monkey", "snake", "wildlife", "other"];
const TYPES: { v: IncidentType; label: string }[] = [
  { v: "injured", label: "Injured" },
  { v: "trapped", label: "Trapped / stuck" },
  { v: "sick", label: "Sick / weak" },
  { v: "attacked", label: "Attacked / abused" },
  { v: "abandoned", label: "Abandoned / orphaned" },
  { v: "other", label: "Other" },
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
  const [accuracy, setAccuracy] = useState<{ lat: number; lng: number; meters: number } | null>(null);
  const [address, setAddress] = useState("");
  const landmarkTouched = useRef(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [ack, setAck] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ id: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Live AI-triage preview from the server API (debounced).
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
        /* address is a convenience; the coordinates are what matter */
      }
    }, 300);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [pos]);

  function locate() {
    if (!navigator.geolocation) return setGpsMsg("GPS not supported - tap the map instead.");
    setGpsMsg("Locating…");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setPos({ lat: p.coords.latitude, lng: p.coords.longitude });
        setAccuracy({ lat: p.coords.latitude, lng: p.coords.longitude, meters: p.coords.accuracy });
        setGpsMsg(`Location captured (accurate to about ${Math.round(p.coords.accuracy)} m). Drag the pin if it is slightly off.`);
      },
      () => setGpsMsg("Couldn't get GPS - tap the map to drop a pin instead."),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!pos) return setError("Please share your GPS location or tap the map to place a pin.");
    if (description.trim().length < 5) return setError("Please describe what you see.");
    if (!contact.trim()) return setError("A phone number lets rescuers reach you for directions.");
    if (!ack) return setError("Please confirm the safety notice.");
    setBusy(true);
    try {
      const r = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ species, type, description, photo, lat: pos.lat, lng: pos.lng, landmark, name, contact, safetyAck: true }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return setError(j.error ?? "Could not send the report. Please try again.");
      setDone({ id: j.id });
    } catch {
      setError("Network error - please check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <Card className="mx-auto max-w-xl text-center">
        <div className="text-5xl" aria-hidden>✅</div>
        <h1 className="mt-2 text-2xl font-bold">Report received</h1>
        <p className="mt-1 text-slate-600">
          Case <b className="font-mono">{done.id}</b> was triaged and sent to the nearest verified rescuer.
        </p>
        {preview && (
          <div className="mt-4 rounded-lg bg-slate-50 p-3 text-left text-sm">
            <div className="mb-1 flex items-center gap-2"><PriorityBadge p={preview.priority} /> Expected response within {preview.slaMinutes} min</div>
            <ul className="list-disc pl-5">{preview.advice.map((a) => <li key={a}>{a}</li>)}</ul>
          </div>
        )}
        <div className="mt-5 flex justify-center gap-3">
          <Link href={`/track/${done.id}`} className="rounded-lg bg-leaf-600 px-4 py-2 font-semibold text-white">Track this case</Link>
          <Link href="/" className="rounded-lg border border-slate-300 px-4 py-2 font-semibold">Home</Link>
        </div>
      </Card>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-5">
      <form onSubmit={submit} className="space-y-4 lg:col-span-3">
        <div>
          <h1 className="text-2xl font-bold">Report an animal in need</h1>
          <p className="text-sm text-slate-600">It takes under a minute. Rescuers are alerted immediately.</p>
        </div>
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          ⚠️ Stay at a safe distance. Do not touch injured, frightened or aggressive animals, and never enter water, traffic,
          wells or burning areas to help. Trained rescuers are on the way.
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="species">Animal</label>
            <select id="species" value={species} onChange={(e) => setSpecies(e.target.value)}>
              {SPECIES.map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="type">Incident type</label>
            <select id="type" value={type} onChange={(e) => setType(e.target.value as IncidentType)}>
              {TYPES.map((t) => <option key={t.v} value={t.v}>{t.label}</option>)}
            </select>
          </div>
        </div>
        <div>
          <label htmlFor="desc">What do you see?</label>
          <textarea id="desc" rows={4} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Dog hit by a car, bleeding from the leg and can't stand up" maxLength={1000} />
        </div>
        <div>
          <label htmlFor="photo">Photo (optional)</label>
          <input id="photo" type="file" accept="image/*" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { try { setPhoto(await shrink(f)); } catch { setError("Could not read that image."); } } }} />
          {photo && /* eslint-disable-next-line @next/next/no-img-element */ <img src={photo} alt="Uploaded animal" className="mt-2 h-28 rounded-lg object-cover" />}
        </div>
        <div>
          <label htmlFor="lm">Landmark / address</label>
          <input id="lm" value={landmark} onChange={(e) => { landmarkTouched.current = true; setLandmark(e.target.value); }} placeholder="Near the bus stop on 5th Main" maxLength={160} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="nm">Your name (optional)</label>
            <input id="nm" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="name" />
          </div>
          <div>
            <label htmlFor="ct">Phone *</label>
            <input id="ct" value={contact} onChange={(e) => setContact(e.target.value)} inputMode="tel" maxLength={20} autoComplete="tel" />
            <p className="mt-1 text-xs text-slate-500">Shared only with the assigned rescuer, never shown publicly.</p>
          </div>
        </div>
        <label className="flex items-start gap-2 text-sm font-normal">
          <input type="checkbox" className="mt-1 !w-auto" checked={ack} onChange={(e) => setAck(e.target.checked)} />
          I will keep a safe distance and will not attempt a dangerous rescue myself.
        </label>
        {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm font-medium text-red-700">{error}</p>}
        <Btn type="submit" variant="accent" disabled={busy}>{busy ? "Sending…" : "Send report"}</Btn>
      </form>

      <div className="space-y-4 lg:col-span-2">
        <Card className="space-y-3">
          <h2 className="font-bold">1. Where is the animal?</h2>
          <PlaceSearch
            near={pos ?? undefined}
            onSelect={(p) => { setPos({ lat: p.lat, lng: p.lng }); setAccuracy(null); setGpsMsg("Location set from search. Drag the pin to fine-tune."); }}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Btn variant="ghost" onClick={locate}>📍 Use my current location</Btn>
            <span className="text-xs text-slate-500">{gpsMsg || "or search above / tap the map"}</span>
          </div>
          <Map
            center={pos ? [pos.lat, pos.lng] : CITY_CENTER}
            zoom={pos ? 16 : 11}
            height={340}
            pick={pos}
            accuracy={accuracy}
            onPick={(lat, lng) => { setPos({ lat, lng }); setAccuracy(null); setGpsMsg("Pin placed on the map."); }}
          />
          {pos ? (
            <div className="rounded-lg bg-leaf-50 p-2.5 text-sm">
              <div className="font-semibold text-leaf-700">📍 {address || "Finding address…"}</div>
              <div className="font-mono text-xs text-slate-500">{pos.lat.toFixed(5)}, {pos.lng.toFixed(5)}</div>
            </div>
          ) : (
            <p className="text-xs text-slate-500">Tap the map to drop a pin on the exact spot, or search for a street or landmark.</p>
          )}
        </Card>
        <Card>
          <h2 className="mb-2 font-bold">2. Live AI triage</h2>
          {!preview ? (
            <p className="text-sm text-slate-500">Describe the situation to see its priority.</p>
          ) : (
            <div>
              <div className="flex items-center gap-2"><PriorityBadge p={preview.priority} /><span className="text-sm text-slate-500">score {preview.score}/100</span></div>
              <ul className="mt-2 list-disc pl-5 text-sm text-slate-700">{preview.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
