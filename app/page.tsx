"use client";
import Link from "next/link";
import { computeStats } from "@/lib/engine";
import { CITY_CENTER } from "@/lib/seed";
import Map from "@/components/Map";
import { useStore } from "@/components/Store";
import { Card, PRIORITY_HEX } from "@/components/ui";

const FEATURES = [
  ["🤖", "AI triage", "Every report is scored and ranked Critical / High / Medium / Low, with safety advice."],
  ["📍", "Smart assignment", "Nearest verified, available and species-capable NGO is matched automatically."],
  ["⏱️", "Auto-escalation", "No response within the SLA? The case moves to the next NGO, then to authorities."],
  ["🏥", "Vet loop", "Diagnosis, treatment, medicines and recovery status recorded by verified vets."],
  ["🔖", "Animal digital record", "Every animal gets an ID and QR code carrying its rescue and treatment history."],
  ["🛡️", "Trust & safety", "Verified organisations, role-based access, audit logs, duplicate and fake-report screening."],
];

export default function Home() {
  const { state, ready } = useStore();
  const st = computeStats(state);
  const active = state.cases.filter((c) => c.status !== "closed");

  return (
    <div className="space-y-10">
      <section className="grid items-center gap-8 md:grid-cols-2">
        <div>
          <p className="mb-2 inline-block rounded-full bg-leaf-100 px-3 py-1 text-xs font-bold text-leaf-700">
            Citizens · NGOs · Vets · Authorities - one platform
          </p>
          <h1 className="text-4xl font-extrabold leading-tight md:text-5xl">
            Every animal in need,<br />
            <span className="text-leaf-600">reached faster.</span>
          </h1>
          <p className="mt-4 text-lg text-slate-600">
            See an injured, trapped or sick animal? Report it in under a minute. JeevRaksha triages the case and alerts the
            nearest verified rescuer, then follows it all the way to recovery.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/report" className="rounded-lg bg-paw-500 px-5 py-3 font-bold text-white shadow hover:bg-paw-600">
              Report an animal
            </Link>
            <Link href="/login" className="rounded-lg border border-slate-300 bg-white px-5 py-3 font-semibold hover:bg-slate-50">
              Try the NGO / Vet / Admin dashboards
            </Link>
          </div>
          <p className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            ⚠️ <b>Safety first:</b> never attempt a dangerous rescue yourself. Keep your distance, stay safe, and let trained
            responders handle it.
          </p>
        </div>
        <div>
          {ready ? (
            <Map
              center={CITY_CENTER}
              height={360}
              markers={[
                ...active.map((c) => ({ lat: c.lat, lng: c.lng, color: PRIORITY_HEX[c.priority], label: `${c.id} · ${c.priority} · ${c.species}`, href: `/track/${c.id}` })),
                ...state.orgs.filter((o) => o.verified && o.kind !== "authority").map((o) => ({ lat: o.lat, lng: o.lng, color: "#1d6a47", square: true, label: `${o.name} (${o.kind})` })),
              ]}
            />
          ) : (
            <div className="h-[360px] animate-pulse rounded-xl bg-slate-200" />
          )}
          <p className="mt-2 text-xs text-slate-500">Live demo map: circles are active cases (colour = priority), squares are verified responders.</p>
        </div>
      </section>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          ["Active cases", st.active],
          ["Critical right now", st.critical],
          ["Animals helped", st.closed],
          ["Avg. response (min)", st.avgResponseMin ? st.avgResponseMin.toFixed(1) : "-"],
        ].map(([k, v]) => (
          <Card key={String(k)}>
            <div className="text-3xl font-extrabold text-leaf-700">{v}</div>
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
    </div>
  );
}
