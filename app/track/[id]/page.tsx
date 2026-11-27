"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import Map from "@/components/Map";
import { slaFor, useStore } from "@/components/Store";
import { Card, Loading, PriorityBadge, SlaTimer, Stepper, timeAgo } from "@/components/ui";
import { PRIORITY_HEX } from "@/components/ui";

export default function Track() {
  const { id } = useParams<{ id: string }>();
  const { state, ready, now } = useStore();
  if (!ready) return <Loading />;
  const c = state.cases.find((x) => x.id === id);
  if (!c) return <Card>Case <b>{id}</b> not found on this device. Case data in this demo is stored in the browser that created it.</Card>;
  const org = state.orgs.find((o) => o.id === c.orgId);
  const vet = state.orgs.find((o) => o.id === c.vetId);
  const mine = state.notifications.filter((n) => n.to === `citizen:${c.id}`);

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-4 lg:col-span-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-mono text-2xl font-bold">{c.id}</h1>
            <PriorityBadge p={c.priority} />
            <SlaTimer c={c} now={now} sla={slaFor(c)} />
          </div>
          <p className="text-sm text-slate-500">
            {c.species} · {c.type} · reported {timeAgo(c.createdAt, now)} {c.landmark && `· ${c.landmark}`}
          </p>
        </div>
        <Stepper status={c.status} />
        {c.escalatedToAuthority && (
          <p className="rounded-lg bg-red-50 p-3 text-sm font-medium text-red-700">This case was escalated to the authorities because no NGO could respond in time.</p>
        )}
        <Card>
          <h2 className="mb-2 font-bold">Status</h2>
          <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
            <dt className="text-slate-500">Responder</dt><dd>{c.accepted ? org?.name : org ? `Waiting for ${org.name}` : "Authorities"}</dd>
            <dt className="text-slate-500">Rescuer</dt><dd>{c.rescuer ?? "Not assigned yet"}</dd>
            <dt className="text-slate-500">Vehicle</dt><dd>{c.vehicle ?? "-"}</dd>
            <dt className="text-slate-500">Veterinarian</dt><dd>{vet?.name ?? "-"}</dd>
            <dt className="text-slate-500">Animal ID</dt><dd><Link className="font-mono text-leaf-700 underline" href={`/animal/${c.animalId}`}>{c.animalId}</Link></dd>
          </dl>
        </Card>
        <Card>
          <h2 className="mb-2 font-bold">Timeline</h2>
          <ol className="relative space-y-3 border-l-2 border-leaf-100 pl-4">
            {[...c.timeline].reverse().map((t, i) => (
              <li key={i}>
                <span className="absolute -left-[7px] mt-1.5 h-3 w-3 rounded-full bg-leaf-500" aria-hidden />
                <div className="text-sm font-medium">{t.text}</div>
                <div className="text-xs text-slate-400">{new Date(t.at).toLocaleString()} · {t.by}</div>
              </li>
            ))}
          </ol>
        </Card>
      </div>
      <div className="space-y-4">
        <Map center={[c.lat, c.lng]} zoom={14} height={240} markers={[{ lat: c.lat, lng: c.lng, color: PRIORITY_HEX[c.priority], label: c.id }, ...(org ? [{ lat: org.lat, lng: org.lng, color: "#1d6a47", square: true, label: org.name }] : [])]} />
        <Card>
          <h2 className="mb-1 font-bold">Safety advice</h2>
          <ul className="list-disc pl-5 text-sm text-slate-700">{c.advice.map((a) => <li key={a}>{a}</li>)}</ul>
        </Card>
        <Card>
          <h2 className="mb-1 font-bold">Updates sent to you</h2>
          {mine.length === 0 && <p className="text-sm text-slate-500">None yet.</p>}
          <ul className="space-y-1 text-sm">{mine.slice(0, 8).map((n) => <li key={n.id}>🔔 {n.text} <span className="text-xs text-slate-400">{timeAgo(n.at, now)}</span></li>)}</ul>
        </Card>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {c.photo && <img src={c.photo} alt="Reported animal" className="w-full rounded-xl" />}
      </div>
    </div>
  );
}
