"use client";
import { Activity, AlertTriangle, ArrowUpRight, Building2, Check, CheckCircle2, ClipboardList, Clock, FastForward, FlaskConical, KeyRound, Mail, MapPin, Phone, ShieldCheck, Siren, UserPlus, Users, X } from "lucide-react";
import { useState } from "react";
import AdminInsights from "@/components/AdminInsights";
import AdminReadiness from "@/components/AdminReadiness";
import Guard from "@/components/Guard";
import Map from "@/components/Map";
import { useStore } from "@/components/Store";
import { usePoll } from "@/components/usePoll";
import { Alert, Badge, Btn, Card, CaseLink, Empty, ORG_ICON, PRIORITY_HEX, PageHeader, PriorityBadge, SectionTitle, Stat, StatusPill, timeAgo } from "@/components/ui";
import { computeStats } from "@/lib/engine";
import { CITY_CENTER } from "@/lib/seed";
import type { Org } from "@/lib/types";

interface UserRow {
  id: string;
  email: string;
  role: string;
  org_id: string | null;
  name: string;
  disabled: boolean;
  created_at: string;
}

function Bars({ data, color = "bg-leaf-500" }: { data: Record<string, number>; color?: string }) {
  const entries = Object.entries(data).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...entries.map((e) => e[1]));
  if (!entries.length) return <p className="text-sm text-ink-500">No data yet.</p>;
  return (
    <ul className="space-y-2">
      {entries.map(([k, v]) => (
        <li key={k} className="flex items-center gap-2 text-sm">
          <span className="w-20 shrink-0 capitalize text-ink-500">{k}</span>
          <div className="h-2.5 flex-1 rounded-full bg-slate-100"><div className={`h-2.5 rounded-full ${color}`} style={{ width: `${(v / max) * 100}%` }} /></div>
          <span className="w-6 text-right font-semibold">{v}</span>
        </li>
      ))}
    </ul>
  );
}

function Application({ o, onAct }: { o: Org; onAct: (b: Record<string, unknown>) => Promise<void> }) {
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState("");
  return (
    <Card className="!border-l-4 !border-l-amber-400">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-bold">{o.name}</h3>
            <Badge tone="blue">{o.kind === "ngo" ? "NGO" : "Veterinarian"}</Badge>
            {o.createdAt && <span className="text-xs text-ink-500">applied {timeAgo(o.createdAt, Date.now())}</span>}
          </div>
          <dl className="mt-3 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
            <div className="flex items-center gap-2"><ClipboardList className="h-4 w-4 text-slate-400" /><span className="text-ink-500">Registration</span> <b className="font-mono">{o.registration}</b></div>
            <div className="flex items-center gap-2"><Building2 className="h-4 w-4 text-slate-400" /><span className="text-ink-500">Contact</span> <b>{o.contactName}</b></div>
            <div className="flex items-center gap-2"><Mail className="h-4 w-4 text-slate-400" /><a className="font-medium underline" href={`mailto:${o.email}`}>{o.email}</a></div>
            <div className="flex items-center gap-2"><Phone className="h-4 w-4 text-slate-400" /><a className="font-medium underline" href={`tel:${o.phone}`}>{o.phone}</a></div>
            <div className="flex items-start gap-2 sm:col-span-2"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" /><span>{o.address} <a className="ml-1 text-leaf-700 underline" target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${o.lat}&mlon=${o.lng}#map=16/${o.lat}/${o.lng}`}>view on map <ArrowUpRight className="inline h-3 w-3" /></a></span></div>
          </dl>
          {o.kind === "ngo" && (
            <p className="mt-2 text-xs text-ink-500">Handles: {o.species.join(", ")} · {o.rescuers.length} rescuer(s) · {o.vehicles.length} vehicle(s)</p>
          )}
        </div>
      </div>
      {rejecting ? (
        <div className="mt-4 space-y-2">
          <label htmlFor={`note-${o.id}`}>Reason shown to the applicant</label>
          <input id={`note-${o.id}`} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Registration number could not be verified" maxLength={300} />
          <div className="flex gap-2">
            <Btn variant="danger" size="sm" disabled={note.trim().length < 3} onClick={() => onAct({ action: "reject", orgId: o.id, note })}>Confirm rejection</Btn>
            <Btn variant="ghost" size="sm" onClick={() => setRejecting(false)}>Cancel</Btn>
          </div>
        </div>
      ) : (
        <div className="mt-4 flex gap-2">
          <Btn size="sm" onClick={() => onAct({ action: "approve", orgId: o.id })}><Check className="h-4 w-4" /> Approve</Btn>
          <Btn size="sm" variant="ghost" onClick={() => setRejecting(true)}><X className="h-4 w-4" /> Reject</Btn>
        </div>
      )}
    </Card>
  );
}

function UsersPanel({ onAct }: { onAct: (b: Record<string, unknown>) => Promise<void> }) {
  const { data } = usePoll<{ users: UserRow[] }>("/api/console/users", 15000);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  return (
    <section>
      <SectionTitle count={data?.users.length}>Users &amp; access</SectionTitle>
      <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        <Card className="overflow-x-auto !p-0">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-ink-500"><tr><th className="p-3">User</th><th>Role</th><th>Status</th><th className="pr-3 text-right">Actions</th></tr></thead>
            <tbody>
              {(data?.users ?? []).map((u) => (
                <tr key={u.id} className="border-t border-slate-100">
                  <td className="p-3"><div className="font-medium">{u.name}</div><div className="text-xs text-ink-500">{u.email}</div></td>
                  <td><Badge tone={u.role === "admin" ? "blue" : "slate"}>{u.role}</Badge></td>
                  <td>{u.disabled ? <Badge tone="red">disabled</Badge> : <Badge tone="green">active</Badge>}</td>
                  <td className="space-x-1 pr-3 text-right">
                    <Btn size="sm" variant="ghost" title="Issue a temporary password" onClick={() => onAct({ action: "resetPassword", userId: u.id })}><KeyRound className="h-3.5 w-3.5" /> Reset</Btn>
                    <Btn size="sm" variant="ghost" onClick={() => onAct({ action: "disableUser", userId: u.id, disabled: !u.disabled })}>{u.disabled ? "Enable" : "Disable"}</Btn>
                  </td>
                </tr>
              ))}
              {!data && <tr><td className="p-4 text-ink-500" colSpan={4}>Loading…</td></tr>}
            </tbody>
          </table>
        </Card>
        <Card>
          <h3 className="mb-1 flex items-center gap-2 font-bold"><UserPlus className="h-4 w-4 text-leaf-700" /> Add an administrator</h3>
          <p className="mb-3 text-xs text-ink-500">They receive a temporary password (shown once) and should change it after signing in.</p>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void onAct({ action: "addAdmin", email, name }).then(() => { setEmail(""); setName(""); }); }}>
            <div><label htmlFor="an">Name</label><input id="an" value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} /></div>
            <div><label htmlFor="ae">Email</label><input id="ae" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
            <Btn type="submit" disabled={!email || !name}>Create administrator</Btn>
          </form>
        </Card>
      </div>
    </section>
  );
}

function Dashboard() {
  const { state, act, now } = useStore();
  const [notice, setNotice] = useState<{ tone: "success" | "error" | "warn"; text: React.ReactNode } | null>(null);
  const st = computeStats(state);
  const active = state.cases.filter((c) => c.status !== "closed");
  const escalated = state.cases.filter((c) => (c.escalatedToAuthority || c.escalations > 0) && c.status !== "closed");
  const flagged = state.cases.filter((c) => c.flags.length > 0);
  const applications = state.orgs.filter((o) => !o.verified && !o.rejected && o.kind !== "authority");
  const decided = state.orgs.filter((o) => o.kind !== "authority");
  const hasDemo = state.orgs.some((o) => o.demo);

  const run = async (body: Record<string, unknown>) => {
    const r = await act(body);
    if (!r.ok) return setNotice({ tone: "error", text: r.error ?? "Failed" });
    const d = r.data ?? {};
    if (d.tempPassword) {
      setNotice({ tone: "warn", text: <span>Temporary password for <b>{String(d.email)}</b>: <code className="select-all rounded bg-white px-2 py-0.5 font-mono font-bold">{String(d.tempPassword)}</code>. Shown once - share it securely.</span> });
    } else if (d.removed) {
      const rm = d.removed as { orgs: number; cases: number };
      setNotice({ tone: "success", text: `Sample data removed (${rm.orgs} organisations, ${rm.cases} cases).` });
    } else setNotice(null);
  };

  return (
    <div className="space-y-10">
      <PageHeader
        title="Administration"
        icon={ShieldCheck}
        subtitle="Verify organisations, monitor every case, and keep response times healthy"
        actions={
          <>
            <Btn variant="ghost" onClick={() => run({ action: "fastForward" })} title="Simulates 10 minutes passing and runs the SLA escalation sweep"><FastForward className="h-4 w-4" /> Test escalation</Btn>
            {hasDemo && (
              <Btn variant="ghost" onClick={() => { if (window.confirm("Remove the sample organisations, their logins and sample cases? Real organisations and reports are kept.")) void run({ action: "removeDemo" }); }}>
                <FlaskConical className="h-4 w-4" /> Remove sample data
              </Btn>
            )}
          </>
        }
      />
      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

      <section className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        <Stat icon={Activity} value={st.total} label="Total cases" />
        <Stat icon={Clock} value={st.active} label="Active" tone="amber" />
        <Stat icon={Siren} value={st.critical} label="Critical open" tone="red" />
        <Stat icon={AlertTriangle} value={st.escalated} label="Escalated" tone="red" />
        <Stat icon={ClipboardList} value={applications.length} label="Pending applications" tone={applications.length ? "amber" : "slate"} />
        <Stat icon={CheckCircle2} value={st.avgResponseMin ? `${st.avgResponseMin.toFixed(1)}m` : "–"} label="Avg response" tone="blue" />
      </section>

      <AdminReadiness />

      <section>
        <SectionTitle count={applications.length}>Organisation applications</SectionTitle>
        {applications.length === 0 ? (
          <Empty icon={ClipboardList}>No applications waiting. When an NGO or vet registers, it appears here for your review.</Empty>
        ) : (
          <div className="space-y-3">{applications.map((o) => <Application key={o.id} o={o} onAct={run} />)}</div>
        )}
      </section>

      <AdminInsights state={state} now={now} />

      <section className="grid items-start gap-6 lg:grid-cols-[1.8fr_1fr]">
        <div>
          <SectionTitle>Active cases &amp; rescue hotspots</SectionTitle>
          <Map
            center={CITY_CENTER}
            height={460}
            fitKey="admin"
            heat={state.cases.map((c) => ({ lat: c.lat, lng: c.lng, weight: c.priority === "critical" ? 3 : c.priority === "high" ? 2 : 1 }))}
            markers={[
              ...state.orgs.filter((o) => o.kind !== "authority" && (o.verified || !o.rejected)).map((o) => ({ kind: "org" as const, icon: ORG_ICON[o.kind], lat: o.lat, lng: o.lng, color: o.verified ? "#157c52" : "#94a3b8", label: o.name, sub: `${o.kind}${o.verified ? "" : " - pending approval"}` })),
              ...active.filter((c) => c.trip?.active && c.live).map((c) => ({ kind: "org" as const, icon: "van", lat: c.live!.lat, lng: c.live!.lng, color: "#0b57d0", label: `Rescuer en route · ${c.id}`, sub: `${c.species} · live GPS`, href: `/track/${c.id}` })),
              ...active.map((c) => ({ lat: c.lat, lng: c.lng, color: PRIORITY_HEX[c.priority], pulse: c.priority === "critical", label: `${c.id} · ${c.priority}`, sub: `${c.species} · ${c.status}`, href: `/track/${c.id}` })),
            ]}
          />
          <p className="mt-2 text-xs text-ink-500">Heatmap shows incident density. Grey badges are organisations still awaiting approval.</p>
        </div>
        <div className="space-y-4">
          <Card><h3 className="mb-3 font-bold">By priority</h3><Bars data={st.byPriority} color="bg-red-500" /></Card>
          <Card><h3 className="mb-3 font-bold">By species</h3><Bars data={st.bySpecies} /></Card>
          <Card><h3 className="mb-3 font-bold">By incident</h3><Bars data={st.byType} color="bg-paw-500" /></Card>
        </div>
      </section>

      <section>
        <SectionTitle count={escalated.length}>Escalations needing attention</SectionTitle>
        <Card className="overflow-x-auto !p-0">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-ink-500"><tr><th className="p-3">Case</th><th>Priority</th><th>Species</th><th>Escalations</th><th>State</th></tr></thead>
            <tbody>
              {escalated.map((c) => (
                <tr key={c.id} className="border-t border-slate-100"><td className="p-3"><CaseLink id={c.id} /></td><td><PriorityBadge p={c.priority} /></td><td className="capitalize">{c.species}</td><td>{c.escalations}</td><td>{c.escalatedToAuthority ? <Badge tone="red">With authority</Badge> : <Badge tone="amber">Re-offered to NGO</Badge>}</td></tr>
              ))}
              {escalated.length === 0 && <tr><td className="p-4 text-ink-500" colSpan={5}>No open escalations.</td></tr>}
            </tbody>
          </table>
        </Card>
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        <div>
          <SectionTitle count={decided.length}>Organisations</SectionTitle>
          <Card className="max-h-[28rem] space-y-1 overflow-auto !p-3">
            {decided.map((o) => (
              <div key={o.id} className="flex items-center justify-between gap-2 rounded-xl p-2 text-sm hover:bg-slate-50">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 font-semibold"><span className="truncate">{o.name}</span>{o.demo && <Badge tone="slate">sample</Badge>}</div>
                  <div className="text-xs text-ink-500">{o.kind} · {o.registration || "-"} · {o.verified ? "approved" : o.rejected ? "rejected" : "pending"}</div>
                </div>
                {o.verified ? <Btn size="sm" variant="ghost" onClick={() => run({ action: "revoke", orgId: o.id })}>Revoke</Btn> : <Btn size="sm" onClick={() => run({ action: "approve", orgId: o.id })}>{o.rejected ? "Approve anyway" : "Approve"}</Btn>}
              </div>
            ))}
          </Card>
        </div>
        <div>
          <SectionTitle>NGO performance</SectionTitle>
          <Card className="overflow-x-auto !p-0">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-ink-500"><tr><th className="p-3">NGO</th><th>Handled</th><th>Closed</th><th>Avg response</th></tr></thead>
              <tbody>
                {st.ngoPerf.map((p) => (
                  <tr key={p.org.id} className="border-t border-slate-100"><td className="p-3">{p.org.name}{!p.org.verified && <span className="ml-1 text-xs text-amber-600">(unverified)</span>}</td><td>{p.handled}</td><td>{p.closed}</td><td>{p.avgMin ? `${p.avgMin.toFixed(1)} min` : "–"}</td></tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
      </section>

      <section>
        <SectionTitle count={flagged.length}>Flagged reports</SectionTitle>
        <Card className="space-y-3">
          {flagged.map((c) => (
            <div key={c.id} className="text-sm"><div className="flex items-center gap-2"><CaseLink id={c.id} /> <StatusPill status={c.status} /></div><ul className="ml-5 mt-1 list-disc text-amber-800">{c.flags.map((f) => <li key={f}>{f}</li>)}</ul></div>
          ))}
          {flagged.length === 0 && <p className="text-sm text-ink-500">No flagged reports. Duplicate and suspicious reports are screened automatically.</p>}
        </Card>
      </section>

      <UsersPanel onAct={run} />

      <section>
        <SectionTitle><Users className="h-4 w-4 text-slate-400" /> Audit log</SectionTitle>
        <Card className="max-h-96 overflow-auto !p-0">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-slate-50 text-left text-xs uppercase tracking-wide text-ink-500"><tr><th className="p-3">When</th><th>Actor</th><th>Action</th><th>Detail</th></tr></thead>
            <tbody>
              {state.audit.slice(0, 80).map((a) => (
                <tr key={a.id} className="border-t border-slate-100"><td className="whitespace-nowrap p-3 text-ink-500">{timeAgo(a.at, now)}</td><td>{a.actor}</td><td className="font-mono text-xs">{a.action}</td><td>{a.detail}</td></tr>
              ))}
            </tbody>
          </table>
        </Card>
      </section>
    </div>
  );
}

export default function AdminPage() {
  return <Guard role="admin">{() => <Dashboard />}</Guard>;
}
