"use client";
import { useState } from "react";
import Guard from "@/components/Guard";
import Map from "@/components/Map";
import { slaFor, useStore } from "@/components/Store";
import { Btn, Card, CaseLink, Empty, PRIORITY_HEX, PriorityBadge, SlaTimer, Stepper, timeAgo } from "@/components/ui";
import { acceptCase, advanceCase, assignResources, canAdvance, declineCase, setOrgAvailable } from "@/lib/engine";
import { haversineKm } from "@/lib/geo";
import type { Case, Org } from "@/lib/types";

function ActiveCase({ c, org }: { c: Case; org: Org }) {
  const { update, now } = useStore();
  const [rescuer, setRescuer] = useState(c.rescuer ?? org.rescuers[0] ?? "");
  const [vehicle, setVehicle] = useState(c.vehicle ?? org.vehicles[0] ?? "");
  const chk = canAdvance(c);
  const label: Partial<Record<Case["status"], string>> = { assigned: "Start rescue", rescue: "Hand over to vet", shelter: "Close case" };

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2">
        <CaseLink id={c.id} /> <PriorityBadge p={c.priority} />
        <span className="text-sm text-slate-500">{c.species} · {c.type} · {haversineKm(org.lat, org.lng, c.lat, c.lng).toFixed(1)} km · {timeAgo(c.createdAt, now)}</span>
      </div>
      <p className="my-2 text-sm">{c.description}</p>
      <Stepper status={c.status} />
      {(c.status === "assigned" || c.status === "rescue") && (
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          <select aria-label="Rescuer" value={rescuer} onChange={(e) => setRescuer(e.target.value)}>
            {org.rescuers.map((r) => <option key={r}>{r}</option>)}
          </select>
          <select aria-label="Vehicle" value={vehicle} onChange={(e) => setVehicle(e.target.value)}>
            {org.vehicles.map((v) => <option key={v}>{v}</option>)}
          </select>
          <Btn variant="ghost" onClick={() => update((s, t) => assignResources(s, c.id, rescuer, vehicle, org.name, t))}>
            {c.rescuer ? "Update assignment" : "Assign"}
          </Btn>
        </div>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {label[c.status] && (
          <Btn disabled={!chk.ok} title={chk.reason} onClick={() => update((s, t) => advanceCase(s, c.id, org.name, t))}>
            {label[c.status]}
          </Btn>
        )}
        {c.status === "recovery" && (
          <>
            <Btn onClick={() => update((s, t) => advanceCase(s, c.id, org.name, t, "shelter"))}>Move to shelter</Btn>
            <Btn variant="accent" onClick={() => update((s, t) => advanceCase(s, c.id, org.name, t, "release"))}>Release to habitat</Btn>
          </>
        )}
        {c.status === "treatment" && <span className="text-sm text-slate-500">With veterinarian - awaiting diagnosis/recovery.</span>}
        {!chk.ok && chk.reason && c.status === "assigned" && <span className="text-xs text-amber-700">{chk.reason}</span>}
      </div>
    </Card>
  );
}

function Dashboard({ orgId }: { orgId: string }) {
  const { state, update, now } = useStore();
  const org = state.orgs.find((o) => o.id === orgId);
  if (!org) return <Empty>Organisation not found.</Empty>;
  if (!org.verified)
    return <Card className="mx-auto max-w-lg text-center"><div className="text-4xl">⏳</div><h1 className="mt-2 text-xl font-bold">Verification pending</h1><p className="text-sm text-slate-600">{org.name} (reg. {org.registration}) must be verified by an administrator before receiving cases. Sign in as Admin to verify it.</p></Card>;

  const offers = state.cases.filter((c) => c.orgId === orgId && !c.accepted && c.status === "reported" && !c.escalatedToAuthority)
    .sort((a, b) => haversineKm(org.lat, org.lng, a.lat, a.lng) - haversineKm(org.lat, org.lng, b.lat, b.lng));
  const active = state.cases.filter((c) => c.orgId === orgId && c.accepted && c.status !== "closed");
  const done = state.cases.filter((c) => c.orgId === orgId && c.accepted && c.status === "closed");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-bold">{org.name}</h1><p className="text-sm text-slate-500">NGO dashboard · reg. {org.registration} · handles {org.species.join(", ")}</p></div>
        <label className="flex items-center gap-2 font-normal">
          <input type="checkbox" className="!w-auto" checked={org.available} onChange={(e) => update((s, t) => setOrgAvailable(s, org.id, e.target.checked, t))} />
          Available for new cases
        </label>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section>
            <h2 className="mb-2 text-lg font-bold">Incoming cases ({offers.length})</h2>
            {offers.length === 0 ? <Empty>No pending cases. New nearby reports will appear here.</Empty> : (
              <div className="space-y-3">
                {offers.map((c) => (
                  <Card key={c.id} className="border-l-4" >
                    <div className="flex flex-wrap items-center gap-2">
                      <CaseLink id={c.id} /> <PriorityBadge p={c.priority} /> <SlaTimer c={c} now={now} sla={slaFor(c)} />
                      {c.escalations > 0 && <span className="rounded bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-700">escalated ×{c.escalations}</span>}
                      {c.flags.length > 0 && <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800" title={c.flags.join("; ")}>⚑ flagged</span>}
                    </div>
                    <p className="my-1 text-sm text-slate-500">{c.species} · {c.type} · {haversineKm(org.lat, org.lng, c.lat, c.lng).toFixed(1)} km away · {c.landmark || "no landmark"}</p>
                    <p className="text-sm">{c.description}</p>
                    <ul className="mt-1 text-xs text-slate-500">{c.reasons.slice(1, 4).map((r) => <li key={r}>• {r}</li>)}</ul>
                    <div className="mt-3 flex gap-2">
                      <Btn onClick={() => update((s, t) => acceptCase(s, c.id, org.id, t))}>Accept</Btn>
                      <Btn variant="ghost" onClick={() => update((s, t) => declineCase(s, c.id, org.id, t))}>Decline</Btn>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </section>
          <section>
            <h2 className="mb-2 text-lg font-bold">Active rescues ({active.length})</h2>
            {active.length === 0 ? <Empty>No active rescues.</Empty> : <div className="space-y-3">{active.map((c) => <ActiveCase key={c.id} c={c} org={org} />)}</div>}
          </section>
          <section>
            <h2 className="mb-2 text-lg font-bold">Completed ({done.length})</h2>
            {done.map((c) => <div key={c.id} className="mb-1 text-sm"><CaseLink id={c.id} /> · {c.species} · {c.outcome}</div>)}
            {done.length === 0 && <Empty>Nothing closed yet.</Empty>}
          </section>
        </div>
        <div>
          <h2 className="mb-2 text-lg font-bold">Nearby map</h2>
          <Map center={[org.lat, org.lng]} zoom={12} height={380} markers={[
            { lat: org.lat, lng: org.lng, color: "#1d6a47", square: true, label: "You: " + org.name },
            ...state.cases.filter((c) => c.status !== "closed").map((c) => ({ lat: c.lat, lng: c.lng, color: PRIORITY_HEX[c.priority], label: `${c.id} ${c.priority}`, href: `/track/${c.id}` })),
          ]} />
        </div>
      </div>
    </div>
  );
}

export default function NgoPage() {
  return <Guard role="ngo">{(orgId) => <Dashboard orgId={orgId!} />}</Guard>;
}
