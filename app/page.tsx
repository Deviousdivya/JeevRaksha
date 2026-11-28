"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import Map from "@/components/Map";
import { useStore } from "@/components/Store";
import { usePoll } from "@/components/usePoll";
import { Card, Loading, ORG_ICON, PRIORITY_HEX } from "@/components/ui";
import { APP_MODE, CONSOLE_URL } from "@/lib/mode";
import { CITY_CENTER } from "@/lib/seed";
import type { Priority } from "@/lib/types";

const FEATURES = [
  ["🤖", "Instant triage", "Every report is scored Critical / High / Medium / Low, with safety advice."],
  ["📍", "Nearest verified help", "The closest verified, available NGO that can handle the animal is alerted."],
  ["⏱️", "Never ignored", "No response in time? The case moves to the next NGO, then to the authorities."],
  ["📡", "Live tracking", "Follow your report from rescue to treatment to recovery."],
  ["🔖", "Animal record", "Every animal gets an ID and QR code with its rescue and treatment history."],
  ["🛡️", "Trusted & private", "Verified organisations only. Your phone number is never shown publicly."],
];

interface Overview {
  stats: { active: number; critical: number; closed: number; avgResponseMin: number };
  cases: { id: string; lat: number; lng: number; priority: Priority; species: string; status: string }[];
  orgs: { id: string; name: string; kind: string; lat: number; lng: number }[];
}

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
  const { data } = usePoll<Overview>("/api/public/overview", 6000);
  const st = data?.stats;
  return (
    <div className="space-y-10">
      <section className="grid items-center gap-8 md:grid-cols-2">
        <div>
          <p className="mb-2 inline-block rounded-full bg-leaf-100 px-3 py-1 text-xs font-bold text-leaf-700">Citizens · NGOs · Vets · Authorities - one network</p>
          <h1 className="text-4xl font-extrabold leading-tight md:text-5xl">
            Every animal in need,<br />
            <span className="text-leaf-600">reached faster.</span>
          </h1>
          <p className="mt-4 text-lg text-slate-600">
            See an injured, trapped or sick animal? Report it in under a minute. JeevRaksha triages the case, alerts the nearest verified rescuer, and lets you follow it live all the way to recovery.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/report" className="rounded-lg bg-paw-500 px-5 py-3 font-bold text-white shadow hover:bg-paw-600">Report an animal</Link>
            <Link href="/track" className="rounded-lg border border-slate-300 bg-white px-5 py-3 font-semibold hover:bg-slate-50">Track a case</Link>
            {APP_MODE === "all" && <Link href="/login" className="rounded-lg border border-slate-300 bg-white px-5 py-3 font-semibold hover:bg-slate-50">Staff sign in</Link>}
          </div>
          <p className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            ⚠️ <b>Safety first:</b> never attempt a dangerous rescue yourself. Keep your distance and let trained responders handle it.
          </p>
        </div>
        <div>
          {data ? (
            <Map
              center={CITY_CENTER}
              height={400}
              fitKey="home"
              markers={[
                ...data.cases.map((c) => ({ lat: c.lat, lng: c.lng, color: PRIORITY_HEX[c.priority], pulse: c.priority === "critical", label: `${c.priority[0].toUpperCase()}${c.priority.slice(1)} priority · ${c.species}`, sub: `Status: ${c.status}` })),
                ...data.orgs.map((o) => ({ kind: "org" as const, icon: ORG_ICON[o.kind], lat: o.lat, lng: o.lng, color: "#1d6a47", label: o.name, sub: o.kind === "ngo" ? "Rescue NGO" : o.kind === "vet" ? "Veterinary clinic" : "Shelter" })),
              ]}
            />
          ) : (
            <div className="h-[400px] animate-pulse rounded-xl bg-slate-200" />
          )}
          <p className="mt-2 text-xs text-slate-500">Live map: pins are active cases (colour = priority, pulsing = critical, location approximate); badges are verified rescuers, vets and shelters.</p>
        </div>
      </section>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[["Active cases", st?.active], ["Critical right now", st?.critical], ["Animals helped", st?.closed], ["Avg. response (min)", st ? (st.avgResponseMin ? st.avgResponseMin.toFixed(1) : "-") : undefined]].map(([k, v]) => (
          <Card key={String(k)}>
            <div className="text-3xl font-extrabold text-leaf-700">{v ?? "…"}</div>
            <div className="text-sm text-slate-500">{k}</div>
          </Card>
        ))}
      </section>

      <section>
        <h2 className="mb-4 text-2xl font-bold">How it works</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(([icon, title, body]) => (
            <Card key={title}>
              <div className="text-2xl" aria-hidden>{icon}</div>
              <h3 className="mt-1 font-bold">{title}</h3>
              <p className="text-sm text-slate-600">{body}</p>
            </Card>
          ))}
        </div>
      </section>

      {CONSOLE_URL && (
        <p className="text-sm text-slate-500">
          Are you an NGO, veterinarian or government official? <a className="font-semibold text-leaf-700 underline" href={CONSOLE_URL}>Open the rescue console →</a>
        </p>
      )}
    </div>
  );
}

export default function Home() {
  return APP_MODE === "console" ? <ConsoleHome /> : <PublicHome />;
}
