"use client";
import { CheckCircle2, Circle, Download, Rocket } from "lucide-react";
import { Badge, Card, SectionTitle } from "./ui";
import { usePoll } from "./usePoll";

interface Readiness {
  email: boolean;
  ai: boolean;
  retentionDays: number;
  sampleOrgs: number;
  sampleCases: number;
  adminCount: number;
  placeholderAdmin: boolean;
  pendingApplications: number;
  host: string;
  customDomain: boolean;
  dbMs: number;
}

function Item({ ok, title, detail, optional }: { ok: boolean; title: string; detail: string; optional?: boolean }) {
  return (
    <li className="flex items-start gap-3 py-2.5">
      {ok ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-leaf-600" /> : <Circle className="mt-0.5 h-5 w-5 shrink-0 text-slate-300" />}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">{title}{optional && !ok && <Badge tone="slate">optional</Badge>}</div>
        <div className="text-xs text-ink-500">{detail}</div>
      </div>
    </li>
  );
}

/** Honest go-live checklist computed from the real deployment, plus data exports. */
export default function AdminReadiness() {
  const { data: r } = usePoll<Readiness>("/api/console/readiness", 30_000);
  const items = r
    ? [
        { ok: !r.placeholderAdmin && r.adminCount > 0, title: "Real administrator account", detail: r.placeholderAdmin ? "The bootstrap admin (…@jeevraksha.example) is still active. Add yourself with a real email under Users & access, then disable it." : `${r.adminCount} administrator(s) with real emails.` },
        { ok: r.sampleOrgs === 0 && r.sampleCases === 0, title: "Sample data removed", detail: r.sampleOrgs || r.sampleCases ? `${r.sampleOrgs} sample organisations and ${r.sampleCases} sample cases are still present, and real reports can be routed to sample NGOs. Use “Remove sample data”.` : "No sample organisations or cases.", },
        { ok: r.email, title: "Email delivery configured", detail: r.email ? "Password resets, approvals and reporter updates are emailed." : "Set RESEND_API_KEY and MAIL_FROM so password resets, approval notices and reporter updates can be emailed.", optional: true },
        { ok: r.ai, title: "AI vision triage enabled", detail: r.ai ? "Claude reviews reports (text + photo) after dispatch and can raise urgency." : "Set ANTHROPIC_API_KEY to add an AI second opinion on every report. Rule-based triage works without it.", optional: true },
        { ok: r.customDomain, title: "Custom domain", detail: r.customDomain ? `Serving on ${r.host}.` : `Currently on ${r.host}. Attach your own domains for each site in Vercel.`, optional: true },
        { ok: r.pendingApplications === 0, title: "Applications reviewed", detail: r.pendingApplications ? `${r.pendingApplications} organisation application(s) are waiting for review.` : "No applications waiting.", optional: true },
        { ok: true, title: `Privacy retention: ${r.retentionDays} days`, detail: "Reporter name, phone, email and messages are erased automatically this long after a case closes (RETENTION_DAYS)." },
      ]
    : [];
  const done = items.filter((i) => i.ok).length;

  return (
    <section>
      <SectionTitle right={r && <Badge tone={done === items.length ? "green" : "amber"}>{done}/{items.length} ready</Badge>}>
        <Rocket className="h-5 w-5 text-leaf-700" /> Go-live readiness
      </SectionTitle>
      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <Card>
          {!r ? <p className="text-sm text-ink-500">Checking…</p> : <ul className="divide-y divide-slate-100">{items.map((i) => <Item key={i.title} {...i} />)}</ul>}
          {r && <p className="mt-3 text-xs text-slate-400">Database round-trip {r.dbMs} ms.</p>}
        </Card>
        <Card>
          <h3 className="mb-1 flex items-center gap-2 font-bold"><Download className="h-4 w-4 text-leaf-700" /> Data export</h3>
          <p className="mb-3 text-xs text-ink-500">CSV downloads for reporting and backup. Case exports contain no reporter personal data. Every export is recorded in the audit log.</p>
          <div className="flex flex-wrap gap-2">
            {(["cases", "orgs", "audit"] as const).map((k) => (
              <a key={k} href={`/api/console/export?type=${k}`} className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold capitalize text-ink-700 shadow-sm hover:bg-slate-50">{k}.csv</a>
            ))}
          </div>
        </Card>
      </div>
    </section>
  );
}
