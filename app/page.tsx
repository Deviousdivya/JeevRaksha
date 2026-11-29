"use client";
import { Activity, ArrowRight, BellRing, Building2, Camera, CheckCircle2, Clock, HeartPulse, MapPinned, PawPrint, QrCode, Radar, ShieldCheck, Siren, Timer, WifiOff } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import Map from "@/components/Map";
import { useStore } from "@/components/Store";
import { usePoll } from "@/components/usePoll";
import { Alert, Card, Loading, ORG_ICON, PRIORITY_HEX, Stat } from "@/components/ui";
import { APP_MODE, CONSOLE_URL } from "@/lib/mode";
import { CITY_CENTER } from "@/lib/seed";
import type { Priority } from "@/lib/types";

interface Overview {
  stats: { active: number; critical: number; closed: number; avgResponseMin: number };
  cases: { id: string; lat: number; lng: number; priority: Priority; species: string; status: string }[];
  orgs: { id: string; name: string; kind: string; lat: number; lng: number }[];
}

const STEPS = [
  { icon: Camera, title: "Report in a minute", body: "Share a photo, what you see and the exact spot. Search an address or drop a pin - no account needed." },
  { icon: Siren, title: "Triaged and matched", body: "The case is scored Critical to Low and sent to the nearest verified NGO that can handle that animal." },
  { icon: Activity, title: "Follow it live", body: "Watch the rescuer's route and ETA, then every step through vet care, recovery and release." },
];

const FEATURES = [
  { icon: HeartPulse, title: "Instant triage", body: "Symptoms, species and hazards are scored so the most urgent animals are handled first." },
  { icon: Radar, title: "Nearest verified help", body: "Only approved, available responders that can handle the species are ever alerted." },
  { icon: Timer, title: "Never ignored", body: "No response within the time limit? The case moves to the next NGO, then to the authorities." },
  { icon: MapPinned, title: "Real routes & ETA", body: "Road directions and arrival estimates for rescuers - and for you, while you wait." },
  { icon: QrCode, title: "Animal digital record", body: "Each animal gets an ID and QR code carrying its rescue and treatment history." },
  { icon: ShieldCheck, title: "Trusted & private", body: "Verified organisations, audit trails, fake-report screening. Your phone number is never public." },
];

function ConsoleHome() {
  const { session, ready } = useStore();
  const router = useRouter();
  useEffect(() => {
    if (!ready) return;
    router.replace(session ? { ngo: "/ngo", vet: "/vet", admin: "/admin" }[session.role] : "/login");
  }, [ready, session, router]);
  return <Loading />;
}

function PublicHome() {
  const { data, error } = usePoll<Overview>("/api/public/overview", 6000);
  const st = data?.stats;
  const consoleHref = (p: string) => (APP_MODE === "report" ? `${CONSOLE_URL}${p}` : p);

  return (
    <div className="-mt-8 space-y-20">
      {/* ---------------- hero ---------------- */}
      <section className="relative -mx-4 overflow-hidden px-4 pb-4 pt-12 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
        <div className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-b from-leaf-50 via-white to-transparent" />
        <div className="pointer-events-none absolute -right-24 -top-24 -z-10 h-96 w-96 rounded-full bg-leaf-200/40 blur-3xl" />
        <div className="pointer-events-none absolute -left-24 top-40 -z-10 h-72 w-72 rounded-full bg-paw-100/60 blur-3xl" />
        <div className="mx-auto grid max-w-7xl items-center gap-10 lg:grid-cols-[1.05fr_1fr]">
          <div>
            <span className="eyebrow"><ShieldCheck className="h-3.5 w-3.5" /> Verified NGOs · Veterinarians · Authorities - one network</span>
            <h1 className="mt-5 text-4xl font-extrabold leading-[1.08] sm:text-5xl lg:text-6xl">
              Every animal in need,
              <span className="block bg-gradient-to-r from-leaf-600 to-leaf-400 bg-clip-text text-transparent">reached faster.</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-ink-500">
              See an injured, trapped or sick animal? Report it in under a minute. JeevRaksha triages the case, alerts the nearest verified rescuer, and lets you follow it live all the way to recovery.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/report" className="inline-flex items-center gap-2 rounded-xl bg-paw-500 px-6 py-3.5 text-base font-bold text-white shadow-lift transition hover:bg-paw-600">
                Report an animal <ArrowRight className="h-4 w-4" />
              </Link>
              <Link href="/track" className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-6 py-3.5 text-base font-semibold text-ink-900 shadow-sm transition hover:bg-slate-50">
                Track a case
              </Link>
            </div>
            <ul className="mt-8 grid gap-3 text-sm text-ink-700 sm:grid-cols-3">
              {[
                [Clock, "Under a minute to report"],
                [ShieldCheck, "Verified responders only"],
                [BellRing, "Live updates to recovery"],
              ].map(([Icon, label]) => {
                const I = Icon as typeof Clock;
                return (
                  <li key={String(label)} className="flex items-center gap-2 font-medium">
                    <span className="grid h-8 w-8 place-items-center rounded-lg bg-leaf-100 text-leaf-700"><I className="h-4 w-4" /></span>
                    {String(label)}
                  </li>
                );
              })}
            </ul>
            <div className="mt-6 max-w-xl">
              <Alert tone="warn"><b>Safety first:</b> never attempt a dangerous rescue yourself. Keep your distance and let trained responders handle it.</Alert>
            </div>
          </div>

          <div className="relative">
            <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white p-2 shadow-lift">
              <Map
                center={CITY_CENTER}
                zoom={11}
                height={440}
                fitKey={data ? "home" : undefined}
                markers={
                  data
                    ? [
                        ...data.cases.map((c) => ({ lat: c.lat, lng: c.lng, color: PRIORITY_HEX[c.priority], pulse: c.priority === "critical", label: `${c.priority[0].toUpperCase()}${c.priority.slice(1)} priority · ${c.species}`, sub: `Status: ${c.status}` })),
                        ...data.orgs.map((o) => ({ kind: "org" as const, icon: ORG_ICON[o.kind], lat: o.lat, lng: o.lng, color: "#157c52", label: o.name, sub: o.kind === "ngo" ? "Rescue NGO" : o.kind === "vet" ? "Veterinary clinic" : "Shelter" })),
                      ]
                    : []
                }
              />
            </div>
            <div className="absolute left-5 top-5 flex items-center gap-2 rounded-full bg-white/95 px-3 py-1.5 text-xs font-bold shadow-card">
              {error && !data ? (
                <><WifiOff className="h-3.5 w-3.5 text-amber-600" /> Reconnecting…</>
              ) : (
                <><span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-leaf-500 opacity-60" /><span className="relative inline-flex h-2 w-2 rounded-full bg-leaf-600" /></span> Live network</>
              )}
            </div>
            <div className="absolute bottom-5 left-5 flex flex-wrap gap-x-3 gap-y-1 rounded-xl bg-white/95 px-3 py-2 text-[11px] font-medium shadow-card">
              {(["critical", "high", "medium", "low"] as Priority[]).map((p) => (
                <span key={p} className="flex items-center gap-1 capitalize"><span className="h-2.5 w-2.5 rounded-full" style={{ background: PRIORITY_HEX[p] }} />{p}</span>
              ))}
              <span className="flex items-center gap-1"><PawPrint className="h-3 w-3 text-leaf-700" /> Responder</span>
            </div>
          </div>
        </div>
      </section>

      {/* ---------------- live stats ---------------- */}
      <section aria-label="Live statistics" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat icon={Activity} value={st?.active ?? "–"} label="Active cases" />
        <Stat icon={Siren} value={st?.critical ?? "–"} label="Critical right now" tone="red" />
        <Stat icon={CheckCircle2} value={st?.closed ?? "–"} label="Animals helped" tone="blue" />
        <Stat icon={Clock} value={st ? (st.avgResponseMin ? `${st.avgResponseMin.toFixed(1)} min` : "–") : "–"} label="Average response time" tone="amber" />
      </section>

      {/* ---------------- how it works ---------------- */}
      <section id="how-it-works" className="scroll-mt-24">
        <div className="mx-auto mb-10 max-w-2xl text-center">
          <span className="eyebrow">How it works</span>
          <h2 className="mt-4 text-3xl font-extrabold sm:text-4xl">From “someone should help” to help on the way</h2>
          <p className="mt-3 text-ink-500">Three simple steps, with every step visible to everyone involved.</p>
        </div>
        <div className="grid gap-5 md:grid-cols-3">
          {STEPS.map((s, i) => (
            <Card key={s.title} className="relative !p-6">
              <span className="absolute right-5 top-4 text-5xl font-black text-slate-100">{i + 1}</span>
              <span className="grid h-12 w-12 place-items-center rounded-xl bg-gradient-to-br from-leaf-500 to-leaf-700 text-white shadow-sm"><s.icon className="h-6 w-6" /></span>
              <h3 className="mt-4 text-lg font-bold">{s.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-500">{s.body}</p>
            </Card>
          ))}
        </div>
      </section>

      {/* ---------------- features ---------------- */}
      <section>
        <div className="mx-auto mb-10 max-w-2xl text-center">
          <span className="eyebrow">Built for trust</span>
          <h2 className="mt-4 text-3xl font-extrabold sm:text-4xl">Designed so no animal falls through the cracks</h2>
        </div>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <div key={f.title} className="group rounded-2xl border border-slate-200/80 bg-white p-6 shadow-card transition hover:-translate-y-0.5 hover:shadow-lift">
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-leaf-50 text-leaf-700 transition group-hover:bg-leaf-600 group-hover:text-white"><f.icon className="h-5 w-5" /></span>
              <h3 className="mt-4 font-bold">{f.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-500">{f.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ---------------- responders CTA ---------------- */}
      <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-leaf-700 via-leaf-800 to-leaf-900 p-8 text-white shadow-lift sm:p-12">
        <div className="grid items-center gap-8 lg:grid-cols-[1.4fr_1fr]">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold"><Building2 className="h-3.5 w-3.5" /> For NGOs, veterinarians and government bodies</span>
            <h2 className="mt-4 text-3xl font-extrabold sm:text-4xl">Join the rescue network</h2>
            <p className="mt-3 max-w-xl text-leaf-100">
              Register your organisation, get verified by the Animal Welfare authority, and start receiving nearby cases with routes, resource assignment and full case tracking.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 lg:justify-end">
            <a href={consoleHref("/register")} className="inline-flex items-center gap-2 rounded-xl bg-white px-6 py-3.5 font-bold text-leaf-800 shadow-sm hover:bg-leaf-50">
              Register organisation <ArrowRight className="h-4 w-4" />
            </a>
            <a href={consoleHref("/login")} className="inline-flex items-center rounded-xl border border-white/40 px-6 py-3.5 font-semibold text-white hover:bg-white/10">Sign in</a>
          </div>
        </div>
      </section>
    </div>
  );
}

export default function Home() {
  return APP_MODE === "console" ? <ConsoleHome /> : <PublicHome />;
}
