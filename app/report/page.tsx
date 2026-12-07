"use client";
import { AlertOctagon, Baby, Check, ClipboardCopy, CloudOff, Crosshair, HelpCircle, ImagePlus, Link2, Lock, MapPin, PawPrint, Send, ShieldAlert, Stethoscope, Thermometer, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import Map from "@/components/Map";
import PlaceSearch from "@/components/PlaceSearch";
import Turnstile, { turnstileConfigured } from "@/components/Turnstile";
import { Alert, Btn, Card, PriorityBadge } from "@/components/ui";
import { useT, type Key } from "@/lib/i18n";
import { addMyCase, enqueueReport } from "@/lib/localCases";
import { INDIA_CENTER } from "@/lib/seed";
import type { IncidentType, Priority } from "@/lib/types";

const SPECIES = ["dog", "cat", "cow", "buffalo", "horse", "bird", "monkey", "snake", "wildlife", "other"];
const TYPES: { v: IncidentType; icon: typeof Lock }[] = [
  { v: "injured", icon: AlertOctagon },
  { v: "trapped", icon: Lock },
  { v: "sick", icon: Thermometer },
  { v: "attacked", icon: ShieldAlert },
  { v: "abandoned", icon: Baby },
  { v: "other", icon: HelpCircle },
];

interface Preview {
  priority: Priority;
  score: number;
  reasons: string[];
  advice: string[];
  slaMinutes: number;
}

type Done = { kind: "sent"; id: string; key: string; preview: Preview | null } | { kind: "offline" };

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
  const t = useT();
  const [species, setSpecies] = useState("dog");
  const [type, setType] = useState<IncidentType>("injured");
  const [description, setDescription] = useState("");
  const [landmark, setLandmark] = useState("");
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [email, setEmail] = useState("");
  const [photo, setPhoto] = useState<string>();
  const [pos, setPos] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsMsg, setGpsMsg] = useState("");
  const [locating, setLocating] = useState(false);
  const [accuracy, setAccuracy] = useState<{ lat: number; lng: number; meters: number } | null>(null);
  const [address, setAddress] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [ack, setAck] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<Done | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [humanToken, setHumanToken] = useState<string | null>(null);
  const [humanReset, setHumanReset] = useState(0);
  const landmarkTouched = useRef(false);
  const errRef = useRef<HTMLDivElement>(null);

  // Live triage preview from the server API (debounced). Rule-based and instant; an AI review follows after submit.
  useEffect(() => {
    if (description.trim().length < 8) return setPreview(null);
    const timer = setTimeout(async () => {
      try {
        const r = await fetch("/api/triage", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type, species, description }) });
        if (r.ok) setPreview(await r.json());
      } catch {
        /* preview is optional (and unavailable offline) */
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [type, species, description]);

  // Reverse-geocode the pin into a street address and pre-fill the landmark field.
  useEffect(() => {
    if (!pos) return;
    const ctl = new AbortController();
    setAddress("");
    const timer = setTimeout(async () => {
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
      clearTimeout(timer);
      ctl.abort();
    };
  }, [pos]);

  function locate() {
    if (!navigator.geolocation) return setGpsMsg("Your browser does not support location. Search for an address instead.");
    setLocating(true);
    setGpsMsg(t("rep.locating"));
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLocating(false);
        setPos({ lat: p.coords.latitude, lng: p.coords.longitude });
        setAccuracy({ lat: p.coords.latitude, lng: p.coords.longitude, meters: p.coords.accuracy });
        setGpsMsg(`±${Math.round(p.coords.accuracy)} m`);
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
    if (!pos) return problem(t("err.loc"));
    if (description.trim().length < 5) return problem(t("err.desc"));
    if (!/^[0-9+\-\s()]{6,20}$/.test(contact.trim())) return problem(t("err.phone"));
    if (!ack) return problem(t("err.ack"));
    if (turnstileConfigured && navigator.onLine && !humanToken) return problem("Please complete the human check below.");
    const payload = { species, type, description, photo, lat: pos.lat, lng: pos.lng, landmark, name, contact: contact.trim(), email: email.trim() || undefined, safetyAck: true };

    // No connection: keep the report on the device and send it automatically later.
    const saveOffline = () => {
      if (enqueueReport({ ...payload, queued: true })) setDone({ kind: "offline" });
      else problem("Your device has no free storage to save this report offline. Please try again when you have a connection.");
    };
    if (!navigator.onLine) return saveOffline();

    setBusy(true);
    try {
      const r = await fetch("/api/reports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...payload, turnstile: humanToken }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        setHumanToken(null);
        setHumanReset((n) => n + 1);
        return problem(`${j.error ?? "Could not send the report. Please try again."} (code ${r.status})`);
      }
      addMyCase({ id: j.id, key: j.key, at: Date.now(), species });
      setDone({ kind: "sent", id: j.id, key: j.key, preview });
    } catch {
      saveOffline(); // network failure: never lose a report
    } finally {
      setBusy(false);
    }
  }

  if (done?.kind === "offline") {
    return (
      <div className="mx-auto max-w-xl">
        <Card className="!p-8 text-center">
          <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-blue-100 text-blue-700"><CloudOff className="h-8 w-8" /></span>
          <h1 className="mt-4 text-2xl font-extrabold sm:text-3xl">{t("rcpt.offlineT")}</h1>
          <p className="mt-2 text-ink-500">{t("rcpt.offlineB")}</p>
          <div className="mt-7"><Link href="/" className="rounded-xl border border-slate-300 bg-white px-5 py-3 font-semibold hover:bg-slate-50">{t("rcpt.home")}</Link></div>
        </Card>
      </div>
    );
  }

  if (done?.kind === "sent") {
    return (
      <div className="mx-auto max-w-xl">
        <Card className="!p-8 text-center">
          <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-leaf-100 text-leaf-700"><Check className="h-8 w-8" /></span>
          <h1 className="mt-4 text-2xl font-extrabold sm:text-3xl">{t("rcpt.title")}</h1>
          <p className="mt-2 text-ink-500">{t("rcpt.sub")}</p>
          <div className="mt-6 rounded-2xl border border-leaf-200 bg-leaf-50 p-4">
            <div className="text-xs font-semibold uppercase tracking-wide text-leaf-700">{t("rcpt.id")}</div>
            <div className="mt-1 font-mono text-3xl font-black tracking-wider text-leaf-800">{done.id}</div>
            <button
              onClick={() => navigator.clipboard?.writeText(done.id).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); })}
              className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-leaf-700 hover:underline"
            >
              <ClipboardCopy className="h-4 w-4" /> {copied ? t("rcpt.copied") : t("rcpt.copy")}
            </button>
            <p className="mt-1 text-xs text-ink-500">{t("rcpt.save")}</p>
          </div>
          {done.preview && (
            <div className="mt-5 rounded-2xl bg-slate-50 p-4 text-left text-sm">
              <div className="mb-2 flex flex-wrap items-center gap-2 font-semibold">
                <PriorityBadge p={done.preview.priority} /> ≤ {done.preview.slaMinutes} min
              </div>
              <ul className="list-disc space-y-1 pl-5 text-ink-700">{done.preview.advice.map((a) => <li key={a}>{a}</li>)}</ul>
            </div>
          )}
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <Link href={`/track/${done.id}#k=${done.key}`} className="inline-flex items-center gap-2 rounded-xl bg-leaf-600 px-5 py-3 font-semibold text-white shadow-sm hover:bg-leaf-700"><Link2 className="h-4 w-4" /> {t("rcpt.track")}</Link>
            <Link href="/" className="rounded-xl border border-slate-300 bg-white px-5 py-3 font-semibold hover:bg-slate-50">{t("rcpt.home")}</Link>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-3xl font-extrabold">{t("rep.title")}</h1>
        <p className="mt-1 text-ink-500">{t("rep.sub")}</p>
      </div>
      <div className="mb-6">
        <Alert tone="warn">{t("rep.alert")}</Alert>
      </div>

      <form onSubmit={submit} className="grid items-start gap-6 lg:grid-cols-[1.1fr_1fr]">
        <div className="space-y-6">
          <Card>
            <StepTitle n={1} sub={t("rep.s1sub")}>{t("rep.s1")}</StepTitle>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {TYPES.map((ty) => {
                const on = type === ty.v;
                return (
                  <button
                    key={ty.v}
                    type="button"
                    onClick={() => setType(ty.v)}
                    aria-pressed={on}
                    className={`flex items-center gap-3 rounded-xl border p-3 text-left transition ${on ? "border-leaf-500 bg-leaf-50 ring-4 ring-leaf-100" : "border-slate-200 bg-white hover:border-slate-300"}`}
                  >
                    <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${on ? "bg-leaf-600 text-white" : "bg-slate-100 text-slate-600"}`}><ty.icon className="h-[18px] w-[18px]" /></span>
                    <span><span className="block text-sm font-semibold">{t(`type.${ty.v}` as Key)}</span><span className="block text-xs text-ink-500">{t(`type.${ty.v}.h` as Key)}</span></span>
                  </button>
                );
              })}
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-[180px_1fr]">
              <div>
                <label htmlFor="species">{t("rep.animal")}</label>
                <select id="species" value={species} onChange={(e) => setSpecies(e.target.value)}>
                  {SPECIES.map((s) => <option key={s} value={s}>{t(`species.${s}` as Key)}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="desc">{t("rep.desc")}</label>
                <textarea id="desc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder={t("rep.descPh")} maxLength={1000} />
              </div>
            </div>
            <div className="mt-4">
              <span className="mb-1.5 block text-sm font-medium text-ink-700">{t("rep.photo")}</span>
              {photo ? (
                <div className="relative inline-block">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={photo} alt="Uploaded animal" className="h-32 rounded-xl border border-slate-200 object-cover" />
                  <button type="button" aria-label="Remove photo" onClick={() => setPhoto(undefined)} className="absolute -right-2 -top-2 grid h-6 w-6 place-items-center rounded-full bg-ink-900 text-white shadow"><X className="h-3.5 w-3.5" /></button>
                </div>
              ) : (
                <label htmlFor="photo" className="!mb-0 flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-sm font-medium text-ink-500 hover:bg-slate-100">
                  <ImagePlus className="h-5 w-5" /> {t("rep.addPhoto")}
                  <input id="photo" type="file" accept="image/*" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { try { setPhoto(await shrink(f)); } catch { problem("Could not read that image."); } } }} />
                </label>
              )}
            </div>
          </Card>

          <Card>
            <StepTitle n={3} sub={t("rep.s3sub")}>{t("rep.s3")}</StepTitle>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="nm">{t("rep.name")}</label>
                <input id="nm" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="name" />
              </div>
              <div>
                <label htmlFor="ct">{t("rep.phone")}</label>
                <input id="ct" value={contact} onChange={(e) => setContact(e.target.value)} inputMode="tel" maxLength={20} autoComplete="tel" placeholder="+91 98765 43210" />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="em">{t("rep.email")}</label>
                <input id="em" type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={200} autoComplete="email" />
              </div>
            </div>
            <label className="!mb-0 mt-4 flex cursor-pointer items-start gap-3 rounded-xl bg-slate-50 p-3 text-sm font-normal">
              <input type="checkbox" className="mt-0.5" checked={ack} onChange={(e) => setAck(e.target.checked)} />
              <span>{t("rep.ack")}</span>
            </label>
            <div ref={errRef}>{error && <div className="mt-4"><Alert tone="error">{error}</Alert></div>}</div>
            <div className="mt-5">
              <div className="mb-3"><Turnstile onToken={setHumanToken} resetKey={humanReset} /></div>
              <Btn type="submit" variant="accent" size="lg" disabled={busy} className="w-full sm:w-auto">
                <Send className="h-4 w-4" /> {busy ? t("rep.sending") : t("rep.send")}
              </Btn>
            </div>
          </Card>
        </div>

        <div className="space-y-6 lg:sticky lg:top-24">
          <Card className="space-y-3">
            <StepTitle n={2} sub={t("rep.s2sub")}>{t("rep.s2")}</StepTitle>
            <PlaceSearch
              near={pos ?? undefined}
              placeholder={t("rep.search")}
              onSelect={(p) => { setPos({ lat: p.lat, lng: p.lng }); setAccuracy(null); setGpsMsg(""); }}
            />
            <div className="flex flex-wrap items-center gap-3">
              <Btn variant="soft" size="sm" onClick={locate} disabled={locating}><Crosshair className="h-4 w-4" /> {locating ? t("rep.locating") : t("rep.useLoc")}</Btn>
              <span className="text-xs text-ink-500">{gpsMsg}</span>
            </div>
            <Map
              center={pos ? [pos.lat, pos.lng] : INDIA_CENTER}
              zoom={pos ? 16 : 4}
              height={320}
              pick={pos}
              accuracy={accuracy}
              onPick={(lat, lng) => { setPos({ lat, lng }); setAccuracy(null); setGpsMsg(""); }}
            />
            {pos ? (
              <div className="flex items-start gap-2.5 rounded-xl bg-leaf-50 p-3">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-leaf-700" />
                <div className="min-w-0 text-sm">
                  <div className="font-semibold text-leaf-800">{address || "…"}</div>
                  <div className="font-mono text-xs text-ink-500">{pos.lat.toFixed(5)}, {pos.lng.toFixed(5)}</div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-ink-500">{t("rep.s2sub")}</p>
            )}
            <div>
              <label htmlFor="lm">{t("rep.landmark")}</label>
              <input id="lm" value={landmark} onChange={(e) => { landmarkTouched.current = true; setLandmark(e.target.value); }} maxLength={160} />
            </div>
          </Card>

          <Card>
            <div className="mb-3 flex items-center gap-2 font-bold"><Stethoscope className="h-5 w-5 text-leaf-700" /> {t("rep.triage")}</div>
            {!preview ? (
              <p className="text-sm text-ink-500">{t("rep.triageHint")}</p>
            ) : (
              <div>
                <div className="flex items-center gap-2"><PriorityBadge p={preview.priority} /><span className="text-sm text-ink-500">{t("rep.urgency")} {preview.score}/100</span></div>
                <ul className="mt-3 space-y-1.5 text-sm text-ink-700">{preview.reasons.map((r) => <li key={r} className="flex gap-2"><PawPrint className="mt-0.5 h-3.5 w-3.5 shrink-0 text-leaf-600" />{r}</li>)}</ul>
              </div>
            )}
          </Card>
        </div>
      </form>
    </div>
  );
}
