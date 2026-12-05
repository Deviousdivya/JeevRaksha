"use client";
import { Activity, BellRing, CheckCircle2, Clock, Compass, ExternalLink, Flag, HandHeart, HeartHandshake, Hourglass, Inbox, MessageCircle, Navigation, Save, ShieldAlert, Undo2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import Guard from "@/components/Guard";
import Map from "@/components/Map";
import type { RouteInfo } from "@/components/MapView";
import { useStore } from "@/components/Store";
import { Alert, Badge, Btn, Card, Empty, PRIORITY_HEX, PageHeader, PriorityBadge, SectionTitle, Stat, formatEta, timeAgo } from "@/components/ui";
import { useLiveShare, type LiveShare } from "@/components/useLiveShare";
import { MAX_ACTIVE_CLAIMS } from "@/lib/engine";
import { haversineKm } from "@/lib/geo";
import type { Case, Org } from "@/lib/types";

const SPECIES = ["dog", "cat", "bird", "other"];
const QUICK = ["Took the animal to a vet", "Gave it a safe spot and water, it is stable", "Handed it over to a rescue team", "The animal was gone when I arrived"];
const navUrl = (c: Case) => `https://www.google.com/maps/dir/?api=1&destination=${c.lat},${c.lng}`;

function SafetyBox() {
  return (
    <Alert tone="warn">
      <b>Stay safe.</b> Never touch aggressive, venomous or wild animals. Do not move a badly hurt animal unless it is in traffic danger, and call a vet or rescue helpline for serious injuries. If it is not safe, release the case.
    </Alert>
  );
}

function MyCase({ c, share, run, now }: { c: Case; share: LiveShare; run: (b: Record<string, unknown>) => Promise<void>; now: number }) {
  const v = c.volunteer!;
  const [note, setNote] = useState("");
  const distM = share.pos ? Math.round(haversineKm(share.pos.lat, share.pos.lng, c.lat, c.lng) * 1000) : null;
  const step = (s: string, extra: Record<string, unknown> = {}) => run({ action: "volStep", caseId: c.id, step: s, ...extra });
  return (
    <Card className="!border-l-4 !border-l-leaf-500">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-sm font-bold">{c.id}</span>
        <PriorityBadge p={c.priority} />
        <Badge tone="green">{v.status === "claimed" ? "You claimed this" : v.status === "en_route" ? "On your way" : v.status === "on_scene" ? "With the animal" : "Helped"}</Badge>
        <span className="text-sm text-ink-500">{c.species} · {c.type} · claimed {timeAgo(v.claimedAt, now)}</span>
      </div>
      <p className="my-2.5 text-sm">{c.description}</p>
      <p className="mb-3 text-xs text-ink-500">{c.landmark || "Open the map for the exact spot."}</p>

      {(v.status === "en_route" || v.status === "claimed") && distM !== null && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm">
          <Navigation className="h-4 w-4 text-blue-700" />
          <b className="text-blue-900">{distM >= 1000 ? `${(distM / 1000).toFixed(1)} km` : `${distM} m`} to the animal</b>
          {c.trip?.arrivedAt && <Badge tone="green">Arrived (GPS)</Badge>}
          {share.lastSent > 0 && <span className="text-xs text-blue-800">· location shared {timeAgo(share.lastSent, now)}</span>}
        </div>
      )}
      {share.status === "denied" && v.status !== "helped" && <div className="mb-3"><Alert tone="error">Location is blocked. Allow it in your browser settings so the reporter can see you coming.</Alert></div>}

      <div className="flex flex-wrap items-center gap-2">
        {v.status === "claimed" && <Btn onClick={() => step("en_route")}><Navigation className="h-4 w-4" /> On my way</Btn>}
        {v.status === "en_route" && <Btn onClick={() => step("on_scene")}><Flag className="h-4 w-4" /> I&apos;m with the animal</Btn>}
        {v.status !== "helped" && (
          <a href={navUrl(c)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-ink-700 shadow-sm hover:bg-slate-50"><Compass className="h-4 w-4" /> Navigate <ExternalLink className="h-3 w-3" /></a>
        )}
        <Link href={`/track/${c.id}`} className="inline-flex items-center gap-2 rounded-xl bg-slate-100 px-3.5 py-2.5 text-sm font-semibold text-ink-700 hover:bg-slate-200"><MessageCircle className="h-4 w-4" /> Chat with reporter{(c.messages?.length ?? 0) > 0 ? ` (${c.messages!.length})` : ""}</Link>
      </div>

      {v.status === "on_scene" && (
        <div className="mt-4 space-y-2 rounded-xl bg-slate-50 p-3">
          <label htmlFor={`n-${c.id}`}>What did you do? (the reporter sees this)</label>
          <div className="flex flex-wrap gap-1.5">{QUICK.map((q) => <button key={q} type="button" onClick={() => setNote(q)} className="rounded-full border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium hover:bg-leaf-50">{q}</button>)}</div>
          <textarea id={`n-${c.id}`} rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="e.g. Took the dog to Dr. Rao's clinic on 5th Main" />
          <Btn disabled={note.trim().length < 3} onClick={() => step("helped", { note })}><CheckCircle2 className="h-4 w-4" /> Mark as helped</Btn>
        </div>
      )}
      {v.status === "helped" && (
        <p className="mt-3 flex items-center gap-2 rounded-xl bg-leaf-50 p-3 text-sm font-medium text-leaf-800"><Hourglass className="h-4 w-4" /> Thank you. Waiting for the reporter to confirm the animal is safe. You helped: “{v.note}”.</p>
      )}
      {v.status !== "helped" && (
        <button
          className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-red-700"
          onClick={() => { if (window.confirm("Release this case so other volunteers can help?")) void step("release", { note: "volunteer could not continue" }); }}
        >
          <Undo2 className="h-3.5 w-3.5" /> I can&apos;t continue - release it
        </button>
      )}
    </Card>
  );
}

function Settings({ me }: { me: Org }) {
  const { act } = useStore();
  const [radius, setRadius] = useState(me.radiusKm ?? 15);
  const [species, setSpecies] = useState(me.species);
  const [vehicle, setVehicle] = useState(!!me.hasVehicle);
  const [phone, setPhone] = useState(me.phone ?? "");
  const [msg, setMsg] = useState<{ t: "success" | "error"; m: string } | null>(null);
  return (
    <Card>
      <h3 className="mb-1 font-bold">Your volunteer settings</h3>
      <p className="mb-4 text-xs text-ink-500">You are only alerted about animals inside this range, of the kinds you choose.</p>
      <label htmlFor="rad">Range: <b className="text-leaf-700">{radius} km</b></label>
      <input id="rad" type="range" min={1} max={40} value={radius} onChange={(e) => setRadius(Number(e.target.value))} className="!w-full !p-0 accent-[#157c52]" />
      <div className="mt-4 flex flex-wrap gap-2">
        {SPECIES.map((s) => <button key={s} type="button" aria-pressed={species.includes(s)} onClick={() => setSpecies((c) => (c.includes(s) ? c.filter((x) => x !== s) : [...c, s]))} className={`rounded-full border px-3 py-1 text-sm font-medium capitalize ${species.includes(s) ? "border-leaf-500 bg-leaf-600 text-white" : "border-slate-300 bg-white text-ink-700"}`}>{s}</button>)}
      </div>
      <label className="!mb-0 mt-4 flex cursor-pointer items-center gap-3 text-sm font-normal"><input type="checkbox" checked={vehicle} onChange={(e) => setVehicle(e.target.checked)} /> I can transport a small animal</label>
      <div className="mt-4 max-w-xs"><label htmlFor="ph">Phone</label><input id="ph" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={20} /></div>
      {msg && <div className="mt-3"><Alert tone={msg.t}>{msg.m}</Alert></div>}
      <div className="mt-4">
        <Btn onClick={async () => { const r = await act({ action: "updateProfile", species, radiusKm: radius, hasVehicle: vehicle, phone }); setMsg(r.ok ? { t: "success", m: "Saved." } : { t: "error", m: r.error ?? "Could not save" }); }}><Save className="h-4 w-4" /> Save</Btn>
      </div>
    </Card>
  );
}

function Dashboard({ orgId }: { orgId: string }) {
  const { state, act, now } = useStore();
  const [eta, setEta] = useState<RouteInfo | null>(null);
  const [err, setErr] = useState("");
  const me = state.orgs.find((o) => o.id === orgId);
  const mine = state.cases.filter((c) => c.volunteer?.orgId === orgId && c.status !== "closed");
  const tripIds = mine.filter((c) => c.trip?.active && c.volunteer?.status !== "helped").map((c) => c.id);
  const share = useLiveShare(tripIds);
  if (!me) return <Empty>Loading your profile…</Empty>;

  const open = state.cases
    .filter((c) => c.volunteer?.orgId !== orgId && !c.accepted && c.status !== "closed" && (!c.volunteer || c.volunteer.status === "helped"))
    .map((c) => ({ c, km: haversineKm(me.lat, me.lng, c.lat, c.lng) }))
    .sort((a, b) => a.km - b.km);
  const active = mine.find((c) => c.trip?.active && c.volunteer?.status !== "helped");
  const atLimit = mine.filter((c) => c.volunteer?.status !== "helped").length >= MAX_ACTIVE_CLAIMS;

  const run = async (body: Record<string, unknown>) => {
    setErr("");
    const r = await act(body);
    if (!r.ok) setErr(r.error ?? "That did not work");
  };
  const alertsOn = typeof Notification !== "undefined" && Notification.permission === "granted";

  return (
    <div>
      <PageHeader
        title={me.name}
        icon={HeartHandshake}
        subtitle={<span className="flex flex-wrap items-center gap-2"><Badge tone={me.verified ? "green" : "slate"}>{me.verified ? "Verified volunteer" : "Community volunteer"}</Badge> Range {me.radiusKm ?? 15} km · {me.species.join(", ")}</span>}
        actions={
          <label className="!mb-0 flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold shadow-sm">
            <input type="checkbox" checked={me.available} onChange={(e) => void act({ action: "availability", available: e.target.checked })} />
            {me.available ? "Available for alerts" : "Alerts paused"}
          </label>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-3">
        <Stat icon={Inbox} value={open.length} label="Animals needing help in range" tone={open.length ? "red" : "slate"} />
        <Stat icon={Activity} value={mine.length} label="Your active responses" />
        <Stat icon={Clock} value={me.verified ? "Verified" : "Standard"} label="Your access level" tone="blue" />
      </div>

      {typeof Notification !== "undefined" && !alertsOn && Notification.permission !== "denied" && (
        <div className="mb-6">
          <Alert tone="info">
            <span className="flex flex-wrap items-center gap-3"><BellRing className="h-4 w-4" /> Get a pop-up the moment an animal near you needs help (while this page is open).
              <Btn size="sm" variant="ghost" onClick={() => void Notification.requestPermission().then(() => location.reload())}>Turn on alerts</Btn></span>
          </Alert>
        </div>
      )}
      {err && <div className="mb-4"><Alert tone="error">{err}</Alert></div>}

      <div className="grid items-start gap-6 lg:grid-cols-[1.2fr_1fr]">
        <div className="space-y-8">
          <section>
            <SectionTitle count={mine.length}>Your active responses</SectionTitle>
            {mine.length === 0 ? (
              <Empty icon={HandHeart}>You have nothing in progress. When an animal near you needs help, claim it below.</Empty>
            ) : (
              <div className="space-y-3">{mine.map((c) => <MyCase key={c.id} c={c} share={share} run={run} now={now} />)}<SafetyBox /></div>
            )}
          </section>

          <section>
            <SectionTitle count={open.length}>Animals near you that need help</SectionTitle>
            {!me.available ? (
              <Alert tone="info">Your alerts are paused. Switch “Available for alerts” on to see animals near you.</Alert>
            ) : open.length === 0 ? (
              <Empty icon={Inbox}>Nothing needs help in your range right now. We&apos;ll alert you the moment something does.</Empty>
            ) : (
              <div className="space-y-3">
                {open.map(({ c, km }) => (
                  <Card key={c.id}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold">{c.id}</span>
                      <PriorityBadge p={c.priority} />
                      <span className="text-sm text-ink-500">{c.species} · {c.type} · {km.toFixed(1)} km away · reported {timeAgo(c.createdAt, now)}</span>
                    </div>
                    <p className="my-2 text-sm">{c.description}</p>
                    {c.landmark && <p className="mb-2 text-xs text-ink-500">Near {c.landmark}</p>}
                    <div className="flex flex-wrap items-center gap-2">
                      <Btn disabled={atLimit} title={atLimit ? `You already have ${MAX_ACTIVE_CLAIMS} open responses` : undefined} onClick={() => run({ action: "claim", caseId: c.id })}><HandHeart className="h-4 w-4" /> I can help</Btn>
                      <a href={navUrl(c)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-sm font-semibold text-leaf-700 hover:underline"><Compass className="h-4 w-4" /> See route</a>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </section>
          <Settings me={me} />
        </div>

        <div className="space-y-3 lg:sticky lg:top-24">
          <SectionTitle>Map</SectionTitle>
          {active && eta && (
            <div className="flex items-center gap-3 rounded-2xl border border-blue-200 bg-blue-50 p-3.5 text-sm">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-blue-600 text-white"><Navigation className="h-5 w-5" /></span>
              <div><div className="font-bold text-blue-900">{formatEta(eta.durationMin)} · {eta.distanceKm.toFixed(1)} km</div><div className="text-xs text-blue-800">to {active.id} by road (estimate)</div></div>
            </div>
          )}
          <Map
            center={[me.lat, me.lng]}
            zoom={12}
            height={460}
            fitKey={active ? undefined : "vol"}
            route={active && share.pos ? { from: [Math.round(share.pos.lat * 1000) / 1000, Math.round(share.pos.lng * 1000) / 1000], to: [active.lat, active.lng] } : null}
            onRoute={setEta}
            liveMarker={share.pos && tripIds.length ? { lat: share.pos.lat, lng: share.pos.lng, label: "You" } : null}
            markers={[
              { kind: "org", icon: "home", lat: me.lat, lng: me.lng, color: "#157c52", label: "Your area", sub: `${me.radiusKm ?? 15} km range` },
              ...open.map(({ c }) => ({ lat: c.lat, lng: c.lng, color: PRIORITY_HEX[c.priority], pulse: c.priority === "critical", label: `${c.species} · ${c.priority}`, sub: c.landmark || "Needs help" })),
              ...mine.map((c) => ({ lat: c.lat, lng: c.lng, color: "#0b57d0", pulse: true, label: `Your case ${c.id}`, sub: c.species })),
            ]}
          />
          <p className="text-xs text-ink-500">Keep this page open while travelling: browsers pause location updates in the background.</p>
        </div>
      </div>
    </div>
  );
}

export default function VolunteerPage() {
  return <Guard role="volunteer">{(orgId) => <Dashboard orgId={orgId} />}</Guard>;
}
