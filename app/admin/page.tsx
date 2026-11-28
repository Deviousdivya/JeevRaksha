"use client";
import { useState } from "react";
import Guard from "@/components/Guard";
import Map from "@/components/Map";
import { useStore } from "@/components/Store";
import { Btn, Card, CaseLink, ORG_ICON, PRIORITY_HEX, PriorityBadge, StatusPill, timeAgo } from "@/components/ui";
import { computeStats } from "@/lib/engine";
import { CITY_CENTER } from "@/lib/seed";

function Bars({ data, color = "bg-leaf-500" }: { data: Record<string, number>; color?: string }) {
  const entries = Object.entries(data).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...entries.map((e) => e[1]));
  if (!entries.length) return <p className="text-sm text-slate-500">No data.</p>;
  return (
    <ul className="space-y-1.5">
      {entries.map(([k, v]) => (
        <li key={k} className="flex items-center gap-2 text-sm">
          <span className="w-24 shrink-0 capitalize text-slate-600">{k}</span>
          <div className="h-3 flex-1 rounded bg-slate-100"><div className={`h-3 rounded ${color}`} style={{ width: `${(v / max) * 100}%` }} /></div>
          <span className="w-6 text-right font-semibold">{v}</span>
        </li>
      ))}
    </ul>
  );
}

function Dashboard() {
  const { state, act, now } = useStore();
  const [notice, setNotice] = useState("");
  const run = async (body: Record<string, unknown>) => {
    const r = await act(body);
    if (!r.ok) setNotice(r.error ?? "Failed");
    else if (r.data?.newCode) setNotice(`New access code for ${r.data.orgName}: ${r.data.newCode} - shown once, share it securely.`);
    else setNotice("");
  };
  const st = computeStats(state);
  const active = state.cases.filter((c) => c.status !== "closed");
  const escalated = state.cases.filter((c) => (c.escalatedToAuthority || c.escalations > 0) && c.status !== "closed");
  const flagged = state.cases.filter((c) => c.flags.length > 0);
  const pendingOrgs = state.orgs.filter((o) => !o.verified);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-bold">Government / Admin dashboard</h1><p className="text-sm text-slate-500">Monitoring, verification, escalations and statistics</p></div>
        <div className="flex gap-2">
          <Btn variant="accent" onClick={() => run({ action: "fastForward" })} title="Simulates 10 minutes passing and runs the SLA escalation sweep">⏩ Fast-forward 10 min &amp; sweep</Btn>
          <Btn variant="ghost" onClick={() => { if (window.confirm("This deletes ALL cases and restores the sample data. Continue?")) void run({ action: "resetDemo" }); }}>Reset demo data</Btn>
        </div>
      </div>

      {notice && <p role="status" className="break-all rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm font-medium text-amber-900">{notice}</p>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        {[["Total cases", st.total], ["Active", st.active], ["Critical open", st.critical], ["Escalated", st.escalated], ["Flagged", st.flagged], ["Avg response", st.avgResponseMin ? `${st.avgResponseMin.toFixed(1)} min` : "-"]].map(([k, v]) => (
          <Card key={String(k)}><div className="text-2xl font-extrabold text-leaf-700">{v}</div><div className="text-xs text-slate-500">{k}</div></Card>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <h2 className="mb-2 text-lg font-bold">Active cases &amp; rescue hotspots</h2>
          <Map center={CITY_CENTER} height={440} fitKey="admin" heat={state.cases.map((c) => ({ lat: c.lat, lng: c.lng, weight: c.priority === "critical" ? 3 : c.priority === "high" ? 2 : 1 }))}
            markers={[
              ...state.orgs.filter((o) => o.kind !== "authority").map((o) => ({ kind: "org" as const, icon: ORG_ICON[o.kind], lat: o.lat, lng: o.lng, color: o.verified ? "#1d6a47" : "#94a3b8", label: o.name, sub: `${o.kind}${o.verified ? "" : " - unverified"}` })),
              ...active.map((c) => ({ lat: c.lat, lng: c.lng, color: PRIORITY_HEX[c.priority], pulse: c.priority === "critical", label: `${c.id} · ${c.priority}`, sub: `${c.species} · ${c.status}`, href: `/track/${c.id}` })),
            ]} />
          <p className="mt-1 text-xs text-slate-500">Heatmap = incident density (hotspots). Pins = active cases, badges = responders. Use the Satellite button for imagery.</p>
        </div>
        <div className="space-y-4">
          <Card><h3 className="mb-2 font-bold">By priority</h3><Bars data={st.byPriority} color="bg-red-500" /></Card>
          <Card><h3 className="mb-2 font-bold">By species</h3><Bars data={st.bySpecies} /></Card>
          <Card><h3 className="mb-2 font-bold">By incident</h3><Bars data={st.byType} color="bg-paw-500" /></Card>
        </div>
      </div>

      <section>
        <h2 className="mb-2 text-lg font-bold">Escalations needing attention ({escalated.length})</h2>
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-sm"><thead className="bg-slate-50 text-left text-xs uppercase text-slate-500"><tr><th className="p-3">Case</th><th>Priority</th><th>Species</th><th>Escalations</th><th>State</th></tr></thead>
            <tbody>
              {escalated.map((c) => (
                <tr key={c.id} className="border-t"><td className="p-3"><CaseLink id={c.id} /></td><td><PriorityBadge p={c.priority} /></td><td>{c.species}</td><td>{c.escalations}</td><td>{c.escalatedToAuthority ? <b className="text-red-700">With authority</b> : "Re-offered to NGO"}</td></tr>
              ))}
              {escalated.length === 0 && <tr><td className="p-4 text-slate-500" colSpan={5}>No open escalations.</td></tr>}
            </tbody></table>
        </Card>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section>
          <h2 className="mb-2 text-lg font-bold">Organisation verification</h2>
          <Card className="space-y-2">
            {pendingOrgs.length > 0 && <p className="text-sm font-medium text-amber-700">{pendingOrgs.length} awaiting verification</p>}
            {state.orgs.filter((o) => o.kind !== "authority").map((o) => (
              <div key={o.id} className="flex items-center justify-between gap-2 border-b pb-2 text-sm last:border-0">
                <div><div className="font-semibold">{o.name}</div><div className="text-xs text-slate-500">{o.kind} · reg. {o.registration}</div></div>
                {o.verified ? <Btn variant="ghost" onClick={() => run({ action: "revoke", orgId: o.id })}>Revoke ✓</Btn> : <Btn onClick={() => run({ action: "verify", orgId: o.id })}>Verify</Btn>}
                {(o.kind === "ngo" || o.kind === "vet") && <Btn variant="ghost" onClick={() => run({ action: "resetCode", orgId: o.id })} title="Issue a new console access code">New code</Btn>}
              </div>
            ))}
          </Card>
        </section>
        <section>
          <h2 className="mb-2 text-lg font-bold">NGO performance</h2>
          <Card className="overflow-x-auto p-0">
            <table className="w-full text-sm"><thead className="bg-slate-50 text-left text-xs uppercase text-slate-500"><tr><th className="p-3">NGO</th><th>Handled</th><th>Closed</th><th>Avg response</th></tr></thead>
              <tbody>{st.ngoPerf.map((p) => (
                <tr key={p.org.id} className="border-t"><td className="p-3">{p.org.name}{!p.org.verified && <span className="ml-1 text-xs text-amber-600">(unverified)</span>}</td><td>{p.handled}</td><td>{p.closed}</td><td>{p.avgMin ? `${p.avgMin.toFixed(1)} min` : "-"}</td></tr>
              ))}</tbody></table>
          </Card>
        </section>
      </div>

      <section>
        <h2 className="mb-2 text-lg font-bold">Flagged reports - duplicate / fake screening ({flagged.length})</h2>
        <Card className="space-y-2">
          {flagged.map((c) => (
            <div key={c.id} className="text-sm"><CaseLink id={c.id} /> · <StatusPill status={c.status} /> <ul className="ml-5 list-disc text-amber-800">{c.flags.map((f) => <li key={f}>{f}</li>)}</ul></div>
          ))}
          {flagged.length === 0 && <p className="text-sm text-slate-500">No flagged reports.</p>}
        </Card>
      </section>

      <section>
        <h2 className="mb-2 text-lg font-bold">Audit log</h2>
        <Card className="max-h-80 overflow-auto p-0">
          <table className="w-full text-sm"><thead className="sticky top-0 bg-slate-50 text-left text-xs uppercase text-slate-500"><tr><th className="p-3">When</th><th>Actor</th><th>Action</th><th>Detail</th></tr></thead>
            <tbody>{state.audit.slice(0, 80).map((a) => (
              <tr key={a.id} className="border-t"><td className="whitespace-nowrap p-3 text-slate-500">{timeAgo(a.at, now)}</td><td>{a.actor}</td><td className="font-mono text-xs">{a.action}</td><td>{a.detail}</td></tr>
            ))}</tbody></table>
        </Card>
      </section>
    </div>
  );
}

export default function AdminPage() {
  return <Guard role="admin">{() => <Dashboard />}</Guard>;
}
