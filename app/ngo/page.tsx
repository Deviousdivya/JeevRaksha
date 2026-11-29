"use client";
import { Activity, CheckCircle2, Clock, Compass, Inbox, MapPinned, MessageCircle, Save, Siren, Truck, Users } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import Guard from "@/components/Guard";
import Map from "@/components/Map";
import type { RouteInfo } from "@/components/MapView";
import { useStore } from "@/components/Store";
import TagInput from "@/components/TagInput";
import { Alert, Badge, Btn, Card, CaseLink, Empty, PRIORITY_HEX, PageHeader, PriorityBadge, SectionTitle, SlaTimer, Stat, Stepper, formatEta, timeAgo } from "@/components/ui";
import { canAdvance } from "@/lib/engine";
import { haversineKm } from "@/lib/geo";
import { SLA_MINUTES } from "@/lib/triage";
import type { Case, Org } from "@/lib/types";

const SPECIES = ["dog", "cat", "cow", "buffalo", "horse", "bird", "monkey", "snake", "wildlife", "other", "all"];

function ActiveCase({ c, org, onRoute, selected }: { c: Case; org: Org; onRoute: () => void; selected: boolean }) {
  const { act, now } = useStore();
  const [err, setErr] = useState("");
  const run = async (body: Record<string, unknown>) => {
    setErr("");
    const r = await act(body);
    if (!r.ok) setErr(r.error ?? "Failed");
  };
  const [rescuer, setRescuer] = useState(c.rescuer ?? org.rescuers[0] ?? "");
  const [vehicle, setVehicle] = useState(c.vehicle ?? org.vehicles[0] ?? "");
  const chk = canAdvance(c);
  const label: Partial<Record<Case["status"], string>> = { assigned: "Start rescue", rescue: "Hand over to vet", shelter: "Close case" };

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2">
        <CaseLink id={c.id} /> <PriorityBadge p={c.priority} />
        <span className="text-sm text-ink-500">{c.species} · {c.type} · {haversineKm(org.lat, org.lng, c.lat, c.lng).toFixed(1)} km · {timeAgo(c.createdAt, now)}</span>
      </div>
      <p className="my-2.5 text-sm">{c.description}</p>
      {c.reporterContact && (
        <p className="mb-3 text-xs text-ink-500">Reporter: <b>{c.reporterName || "Anonymous"}</b> · <a className="font-mono underline" href={`tel:${c.reporterContact}`}>{c.reporterContact}</a>{c.landmark ? ` · ${c.landmark}` : ""}</p>
      )}
      <Stepper status={c.status} />
      {(c.status === "assigned" || c.status === "rescue") && (
        <div className="mt-4 grid gap-2 sm:grid-cols-3">
          <select aria-label="Rescuer" value={rescuer} onChange={(e) => setRescuer(e.target.value)}>
            {org.rescuers.map((r) => <option key={r}>{r}</option>)}
          </select>
          <select aria-label="Vehicle" value={vehicle} onChange={(e) => setVehicle(e.target.value)}>
            <option value="">No vehicle</option>
            {org.vehicles.map((v) => <option key={v}>{v}</option>)}
          </select>
          <Btn variant="ghost" onClick={() => run({ action: "assign", caseId: c.id, rescuer, vehicle })}>{c.rescuer ? "Update assignment" : "Assign"}</Btn>
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {label[c.status] && <Btn disabled={!chk.ok} title={chk.reason} onClick={() => run({ action: "advance", caseId: c.id })}>{label[c.status]}</Btn>}
        {c.status === "recovery" && (
          <>
            <Btn onClick={() => run({ action: "advance", caseId: c.id, outcome: "shelter" })}>Move to shelter</Btn>
            <Btn variant="accent" onClick={() => run({ action: "advance", caseId: c.id, outcome: "release" })}>Release to habitat</Btn>
          </>
        )}
        {c.status === "treatment" && <span className="text-sm text-ink-500">With veterinarian - awaiting diagnosis and recovery.</span>}
        <Link href={`/track/${c.id}`} className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-2 text-xs font-semibold text-ink-700 hover:bg-slate-200"><MessageCircle className="h-3.5 w-3.5" /> Messages{(c.messages?.length ?? 0) > 0 ? ` (${c.messages!.length})` : ""}</Link>
        {(c.status === "assigned" || c.status === "rescue") && (
          <Btn variant="soft" onClick={onRoute}><Compass className="h-4 w-4" /> {selected ? "Hide route" : "Show route"}</Btn>
        )}
        {!chk.ok && chk.reason && c.status === "assigned" && <span className="text-xs text-amber-700">{chk.reason}</span>}
        {err && <span role="alert" className="text-xs font-medium text-red-700">{err}</span>}
      </div>
    </Card>
  );
}

function TeamEditor({ org }: { org: Org }) {
  const { act } = useStore();
  const [rescuers, setRescuers] = useState(org.rescuers);
  const [vehicles, setVehicles] = useState(org.vehicles);
  const [species, setSpecies] = useState(org.species);
  const [phone, setPhone] = useState(org.phone ?? "");
  const [msg, setMsg] = useState<{ t: "success" | "error"; m: string } | null>(null);
  useEffect(() => {
    setRescuers(org.rescuers);
    setVehicles(org.vehicles);
    setSpecies(org.species);
  }, [org.rescuers, org.vehicles, org.species]);
  return (
    <Card>
      <h3 className="mb-1 flex items-center gap-2 font-bold"><Users className="h-4 w-4 text-leaf-700" /> Team, vehicles &amp; coverage</h3>
      <p className="mb-4 text-xs text-ink-500">Rescuers and vehicles you can assign to cases, and the animals you handle.</p>
      <div className="grid gap-5 md:grid-cols-2">
        <TagInput label="Rescuers" values={rescuers} onChange={setRescuers} placeholder="Add a rescuer" />
        <TagInput label="Vehicles" values={vehicles} onChange={setVehicles} placeholder="Add a vehicle" />
      </div>
      <div className="mt-4">
        <span className="mb-1.5 block text-sm font-medium text-ink-700">Animals you can rescue</span>
        <div className="flex flex-wrap gap-2">
          {SPECIES.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={species.includes(s)}
              onClick={() => setSpecies((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s]))}
              className={`rounded-full border px-3 py-1 text-sm font-medium capitalize ${species.includes(s) ? "border-leaf-500 bg-leaf-600 text-white" : "border-slate-300 bg-white text-ink-700 hover:bg-slate-50"}`}
            >
              {s === "all" ? "Any animal" : s}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-4 max-w-xs">
        <label htmlFor="tp">Contact phone</label>
        <input id="tp" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={20} />
      </div>
      {msg && <div className="mt-4"><Alert tone={msg.t}>{msg.m}</Alert></div>}
      <div className="mt-4">
        <Btn
          onClick={async () => {
            const r = await act({ action: "updateProfile", rescuers, vehicles, species, phone });
            setMsg(r.ok ? { t: "success", m: "Saved." } : { t: "error", m: r.error ?? "Could not save" });
          }}
        >
          <Save className="h-4 w-4" /> Save changes
        </Btn>
      </div>
    </Card>
  );
}

function Dashboard({ orgId }: { orgId: string }) {
  const { state, act, now } = useStore();
  const [selected, setSelected] = useState<string | null>(null);
  const [eta, setEta] = useState<RouteInfo | null>(null);
  const org = state.orgs.find((o) => o.id === orgId);
  if (!org) return <Empty>Loading your organisation…</Empty>;

  if (!org.verified) {
    return (
      <div className="mx-auto max-w-2xl">
        <Card className="!p-8 text-center">
          <span className={`mx-auto grid h-16 w-16 place-items-center rounded-full ${org.rejected ? "bg-red-100 text-red-600" : "bg-amber-100 text-amber-600"}`}>
            {org.rejected ? <Siren className="h-8 w-8" /> : <Clock className="h-8 w-8" />}
          </span>
          <h1 className="mt-4 text-2xl font-extrabold">{org.rejected ? "Application not approved" : "Application under review"}</h1>
          <p className="mx-auto mt-2 max-w-md text-ink-500">
            {org.rejected
              ? "The administrator could not approve this registration."
              : "Thanks for registering. The administrator is verifying your registration details. You will start receiving cases as soon as you are approved - this page updates automatically."}
          </p>
          {org.reviewNote && <div className="mx-auto mt-4 max-w-md"><Alert tone={org.rejected ? "error" : "info"}><b>Administrator&apos;s note:</b> {org.reviewNote}</Alert></div>}
          <dl className="mx-auto mt-6 grid max-w-md gap-x-4 gap-y-2 text-left text-sm sm:grid-cols-[130px_1fr]">
            <dt className="text-ink-500">Organisation</dt><dd className="font-medium">{org.name}</dd>
            <dt className="text-ink-500">Registration</dt><dd className="font-medium">{org.registration}</dd>
            <dt className="text-ink-500">Address</dt><dd className="font-medium">{org.address}</dd>
          </dl>
        </Card>
      </div>
    );
  }

  const offers = state.cases.filter((c) => c.orgId === orgId && !c.accepted && c.status === "reported" && !c.escalatedToAuthority)
    .sort((a, b) => haversineKm(org.lat, org.lng, a.lat, a.lng) - haversineKm(org.lat, org.lng, b.lat, b.lng));
  const active = state.cases.filter((c) => c.orgId === orgId && c.accepted && c.status !== "closed");
  const done = state.cases.filter((c) => c.orgId === orgId && c.accepted && c.status === "closed");
  const target = selected ? state.cases.find((c) => c.id === selected) : undefined;
  const toggle = (id: string) => setSelected((s) => (s === id ? null : id));

  return (
    <div>
      <PageHeader
        title={org.name}
        icon={Truck}
        subtitle={<span className="flex flex-wrap items-center gap-2"><Badge tone="green"><CheckCircle2 className="h-3 w-3" /> Verified NGO</Badge> Handles {org.species.includes("all") ? "all animals" : org.species.join(", ")}</span>}
        actions={
          <label className="!mb-0 flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold shadow-sm">
            <input type="checkbox" checked={org.available} onChange={(e) => void act({ action: "availability", available: e.target.checked })} />
            {org.available ? "Accepting new cases" : "Not accepting cases"}
          </label>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-3">
        <Stat icon={Inbox} value={offers.length} label="Waiting for you" tone={offers.length ? "red" : "slate"} />
        <Stat icon={Activity} value={active.length} label="Active rescues" />
        <Stat icon={CheckCircle2} value={done.length} label="Completed" tone="blue" />
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[1.25fr_1fr]">
        <div className="space-y-8">
          <section>
            <SectionTitle count={offers.length}>Incoming cases</SectionTitle>
            {offers.length === 0 ? <Empty icon={Inbox}>No pending cases. New reports near you appear here within seconds.</Empty> : (
              <div className="space-y-3">
                {offers.map((c) => (
                  <Card key={c.id} className="!border-l-4 !border-l-leaf-500">
                    <div className="flex flex-wrap items-center gap-2">
                      <CaseLink id={c.id} /> <PriorityBadge p={c.priority} /> <SlaTimer c={c} now={now} sla={SLA_MINUTES[c.priority]} />
                      {c.escalations > 0 && <Badge tone="red">escalated ×{c.escalations}</Badge>}
                      {c.flags.length > 0 && <Badge tone="amber">flagged</Badge>}
                    </div>
                    <p className="my-1.5 text-sm text-ink-500">{c.species} · {c.type} · {haversineKm(org.lat, org.lng, c.lat, c.lng).toFixed(1)} km away · {c.landmark || "no landmark"}</p>
                    <p className="text-sm">{c.description}</p>
                    <ul className="mt-1.5 text-xs text-ink-500">{c.reasons.slice(1, 4).map((r) => <li key={r}>• {r}</li>)}</ul>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <Btn onClick={() => void act({ action: "accept", caseId: c.id })}>Accept case</Btn>
                      <Btn variant="ghost" onClick={() => void act({ action: "decline", caseId: c.id })}>Decline</Btn>
                      <Btn variant="soft" onClick={() => toggle(c.id)}><Compass className="h-4 w-4" /> {selected === c.id ? "Hide route" : "Show route"}</Btn>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </section>
          <section>
            <SectionTitle count={active.length}>Active rescues</SectionTitle>
            {active.length === 0 ? <Empty icon={Activity}>No active rescues right now.</Empty> : <div className="space-y-3">{active.map((c) => <ActiveCase key={c.id} c={c} org={org} selected={selected === c.id} onRoute={() => toggle(c.id)} />)}</div>}
          </section>
          <section>
            <SectionTitle count={done.length}>Completed</SectionTitle>
            {done.length === 0 ? <Empty>Nothing closed yet.</Empty> : <Card className="space-y-1.5">{done.map((c) => <div key={c.id} className="flex items-center gap-2 text-sm"><CaseLink id={c.id} /> <span className="text-ink-500">{c.species} · {c.outcome === "release" ? "released" : "sheltered"}</span></div>)}</Card>}
          </section>
          <TeamEditor org={org} />
        </div>

        <div className="space-y-3 lg:sticky lg:top-24">
          <SectionTitle>Live map</SectionTitle>
          {target && eta && (
            <div className="flex items-center gap-3 rounded-2xl border border-blue-200 bg-blue-50 p-3.5 text-sm">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-blue-600 text-white"><MapPinned className="h-5 w-5" /></span>
              <div><div className="font-bold text-blue-900">{formatEta(eta.durationMin)} · {eta.distanceKm.toFixed(1)} km</div><div className="text-xs text-blue-800">Driving to {target.id} (estimate, normal traffic)</div></div>
            </div>
          )}
          <Map
            center={[org.lat, org.lng]}
            zoom={12}
            height={480}
            fitKey={target ? undefined : "ngo"}
            route={target ? { from: [org.lat, org.lng], to: [target.lat, target.lng] } : null}
            onRoute={setEta}
            markers={[
              { kind: "org", icon: "paw", lat: org.lat, lng: org.lng, color: "#157c52", label: "Your base", sub: org.name },
              ...state.cases.filter((c) => c.status !== "closed").map((c) => ({ lat: c.lat, lng: c.lng, color: PRIORITY_HEX[c.priority], pulse: c.priority === "critical" && !c.accepted, label: `${c.id} · ${c.priority}`, sub: `${c.species} · ${c.status}`, href: `/track/${c.id}` })),
            ]}
          />
          <p className="text-xs text-ink-500">Choose “Show route” on a case for road directions and ETA.</p>
        </div>
      </div>
    </div>
  );
}

export default function NgoPage() {
  return <Guard role="ngo">{(orgId) => <Dashboard orgId={orgId} />}</Guard>;
}
