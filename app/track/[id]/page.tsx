"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import Map from "@/components/Map";
import { usePoll } from "@/components/usePoll";
import { useStore } from "@/components/Store";
import { useState } from "react";
import { Card, Loading, PRIORITY_HEX, PriorityBadge, SlaTimer, Stepper, formatEta, timeAgo } from "@/components/ui";
import type { RouteInfo } from "@/components/MapView";
import { APP_MODE } from "@/lib/mode";
import type { PublicCase } from "@/lib/views";

interface Detail {
  case: PublicCase;
  private?: { reporterName: string; reporterContact: string; flags: string[]; reasons: string[]; escalations: number } | null;
}

export default function Track() {
  const { id } = useParams<{ id: string }>();
  const { now } = useStore();
  const staff = APP_MODE === "console";
  const [eta, setEta] = useState<RouteInfo | null>(null);
  const { data, error, loading } = usePoll<Detail>(staff ? `/api/console/cases/${id}` : `/api/reports/${id}`, 4000);

  if (loading && !data) return <Loading />;
  if (error?.status === 401) return <Card>Please <Link className="font-semibold text-leaf-700 underline" href="/login">sign in</Link> to view case details.</Card>;
  if (!data) return <Card>Case <b className="font-mono">{id}</b> was not found. Check the ID and try again.</Card>;
  const c = data.case;
  const priv = data.private;
  const enRoute = !!c.responder && c.accepted && (c.status === "assigned" || c.status === "rescue");

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-4 lg:col-span-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-mono text-2xl font-bold">{c.id}</h1>
            <PriorityBadge p={c.priority} />
            <SlaTimer c={c} now={now} sla={c.slaMinutes} />
            <span className="inline-flex items-center gap-1 text-xs text-leaf-700"><span className="h-2 w-2 animate-pulse rounded-full bg-leaf-500" /> live</span>
          </div>
          <p className="text-sm text-slate-500">
            {c.species} · {c.type} · reported {timeAgo(c.createdAt, now)} {c.landmark && `· ${c.landmark}`}
          </p>
        </div>
        <Stepper status={c.status} />
        {c.escalatedToAuthority && !c.accepted && (
          <p className="rounded-lg bg-red-50 p-3 text-sm font-medium text-red-700">This case was escalated to the authorities because no NGO could respond in time.</p>
        )}
        <Card>
          <h2 className="mb-2 font-bold">Status</h2>
          <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
            <dt className="text-slate-500">Responder</dt>
            <dd>{c.accepted ? c.responder?.name : c.responder ? `Waiting for ${c.responder.name}` : "Authorities"}</dd>
            <dt className="text-slate-500">Rescuer</dt><dd>{c.rescuer ?? "Not assigned yet"}</dd>
            <dt className="text-slate-500">Vehicle</dt><dd>{c.vehicle ?? "-"}</dd>
            <dt className="text-slate-500">Veterinarian</dt><dd>{c.vet?.name ?? "-"}</dd>
            <dt className="text-slate-500">Animal ID</dt>
            <dd><Link className="font-mono text-leaf-700 underline" href={`/animal/${c.animalId}`}>{c.animalId}</Link></dd>
          </dl>
        </Card>
        {priv && (
          <Card className="border-amber-300 bg-amber-50">
            <h2 className="mb-1 font-bold">Reporter (staff only)</h2>
            <p className="text-sm">{priv.reporterName || "Anonymous"} · <a className="font-mono underline" href={`tel:${priv.reporterContact}`}>{priv.reporterContact}</a></p>
            {priv.flags.length > 0 && <ul className="mt-1 list-disc pl-5 text-sm text-amber-900">{priv.flags.map((f) => <li key={f}>⚑ {f}</li>)}</ul>}
            <p className="mt-2 text-xs font-semibold text-slate-600">Why this priority</p>
            <ul className="list-disc pl-5 text-xs text-slate-600">{priv.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
          </Card>
        )}
        <Card>
          <h2 className="mb-2 font-bold">What was reported</h2>
          <p className="text-sm">{c.description || "-"}</p>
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
        {enRoute && eta && (
          <div className="flex items-center gap-3 rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm">
            <span className="text-2xl" aria-hidden>🚑</span>
            <div><div className="font-bold text-blue-900">Help is about {formatEta(eta.durationMin)} away</div><div className="text-xs text-blue-800">{eta.distanceKm.toFixed(1)} km by road from {c.responder?.name} (estimate)</div></div>
          </div>
        )}
        <Map
          center={[c.lat, c.lng]}
          zoom={15}
          height={300}
          fitKey={enRoute ? `${c.id}-route` : undefined}
          route={enRoute && c.responder ? { from: [c.responder.lat, c.responder.lng], to: [c.lat, c.lng] } : null}
          onRoute={setEta}
          markers={[
            { lat: c.lat, lng: c.lng, color: PRIORITY_HEX[c.priority], pulse: c.status !== "closed", label: "Animal location", sub: c.landmark || c.species },
            ...(c.responder ? [{ kind: "org" as const, icon: "paw", lat: c.responder.lat, lng: c.responder.lng, color: "#1d6a47", label: c.responder.name, sub: "Rescue team" }] : []),
          ]}
        />
        <Card>
          <h2 className="mb-1 font-bold">Safety advice</h2>
          <ul className="list-disc pl-5 text-sm text-slate-700">{c.advice.map((a) => <li key={a}>{a}</li>)}</ul>
        </Card>
        {c.photo && /* eslint-disable-next-line @next/next/no-img-element */ <img src={c.photo} alt="Reported animal" className="w-full rounded-xl" />}
      </div>
    </div>
  );
}
