"use client";
import { Activity, CheckCircle2, Clock, Pill, Siren, Stethoscope } from "lucide-react";
import { useState } from "react";
import Guard from "@/components/Guard";
import { useStore } from "@/components/Store";
import { Alert, Badge, Btn, Card, CaseLink, Empty, PageHeader, PriorityBadge, SectionTitle, Stat, StatusPill, timeAgo } from "@/components/ui";
import { canAdvance } from "@/lib/engine";
import type { Case, Treatment } from "@/lib/types";

const RECOVERY: Treatment["recovery"][] = ["critical", "stable", "improving", "recovered"];

function VetCase({ c }: { c: Case }) {
  const { act, now } = useStore();
  const [err, setErr] = useState("");
  const [diagnosis, setDiagnosis] = useState("");
  const [treatment, setTreatment] = useState("");
  const [medicines, setMedicines] = useState("");
  const [recovery, setRecovery] = useState<Treatment["recovery"]>("stable");
  const chk = canAdvance(c);

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2">
        <CaseLink id={c.id} /> <PriorityBadge p={c.priority} /> <StatusPill status={c.status} />
        <span className="text-sm text-ink-500">{c.species} · {c.type} · {timeAgo(c.createdAt, now)} · <a className="font-mono underline" href={`/animal/${c.animalId}`}>{c.animalId}</a></span>
      </div>
      <p className="my-2.5 text-sm">{c.description}</p>
      {c.treatments.length > 0 && (
        <ul className="mb-4 space-y-1.5 rounded-xl bg-slate-50 p-3 text-sm">
          {c.treatments.map((t, i) => (
            <li key={i}><b>{t.diagnosis}</b> - {t.treatment} · <i>{t.medicines}</i> · <Badge tone={t.recovery === "critical" ? "red" : t.recovery === "recovered" ? "green" : "amber"}>{t.recovery}</Badge></li>
          ))}
        </ul>
      )}
      {c.status === "treatment" && !c.receivedAt && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm">
          <span className="min-w-0 flex-1 text-amber-900">Has the animal arrived at your clinic? Confirming lets the reporter know it is safe and being examined.</span>
          <Btn size="sm" onClick={() => void act({ action: "received", caseId: c.id })}>Animal received</Btn>
        </div>
      )}
      {c.receivedAt && c.status === "treatment" && <p className="mb-3 text-xs font-medium text-leaf-700">Received at your clinic {timeAgo(c.receivedAt, now)}.</p>}
      {c.status === "treatment" || c.status === "recovery" ? (
        <form
          className="grid gap-3 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!diagnosis.trim()) return;
            setErr("");
            void act({ action: "treatment", caseId: c.id, diagnosis, treatment, medicines, recovery }).then((r) => {
              if (!r.ok) return setErr(r.error ?? "Failed");
              setDiagnosis("");
              setTreatment("");
              setMedicines("");
            });
          }}
        >
          <input aria-label="Diagnosis" placeholder="Diagnosis *" value={diagnosis} onChange={(e) => setDiagnosis(e.target.value)} />
          <input aria-label="Treatment" placeholder="Treatment given" value={treatment} onChange={(e) => setTreatment(e.target.value)} />
          <input aria-label="Medicines" placeholder="Medicines & dosage" value={medicines} onChange={(e) => setMedicines(e.target.value)} />
          <select aria-label="Recovery status" value={recovery} onChange={(e) => setRecovery(e.target.value as Treatment["recovery"])}>
            {RECOVERY.map((r) => <option key={r} value={r}>Recovery: {r}</option>)}
          </select>
          <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
            <Btn type="submit"><Pill className="h-4 w-4" /> Save treatment note</Btn>
            {c.status === "treatment" && (
              <Btn variant="accent" disabled={!chk.ok} title={chk.reason} onClick={() => void act({ action: "advance", caseId: c.id })}>Move to recovery</Btn>
            )}
            {!chk.ok && c.status === "treatment" && <span className="text-xs text-amber-700">{chk.reason}</span>}
            {err && <span role="alert" className="text-xs font-medium text-red-700">{err}</span>}
          </div>
        </form>
      ) : (
        <p className="text-sm text-ink-500">Case is at stage “{c.status}”.</p>
      )}
    </Card>
  );
}

function Dashboard({ orgId }: { orgId: string }) {
  const { state } = useStore();
  const vet = state.orgs.find((o) => o.id === orgId);
  if (!vet) return <Empty>Loading your clinic…</Empty>;

  if (!vet.verified) {
    return (
      <div className="mx-auto max-w-2xl">
        <Card className="!p-8 text-center">
          <span className={`mx-auto grid h-16 w-16 place-items-center rounded-full ${vet.rejected ? "bg-red-100 text-red-600" : "bg-amber-100 text-amber-600"}`}>
            {vet.rejected ? <Siren className="h-8 w-8" /> : <Clock className="h-8 w-8" />}
          </span>
          <h1 className="mt-4 text-2xl font-extrabold">{vet.rejected ? "Application not approved" : "Application under review"}</h1>
          <p className="mx-auto mt-2 max-w-md text-ink-500">
            {vet.rejected ? "The administrator could not approve this registration." : "The administrator is verifying your licence. You will receive referrals once approved - this page updates automatically."}
          </p>
          {vet.reviewNote && <div className="mx-auto mt-4 max-w-md"><Alert tone={vet.rejected ? "error" : "info"}><b>Administrator&apos;s note:</b> {vet.reviewNote}</Alert></div>}
        </Card>
      </div>
    );
  }

  const mine = state.cases.filter((c) => c.vetId === orgId);
  const open = mine.filter((c) => c.status === "treatment" || c.status === "recovery");
  const past = mine.filter((c) => !open.includes(c));
  return (
    <div>
      <PageHeader title={vet.name} icon={Stethoscope} subtitle={<span className="flex flex-wrap items-center gap-2"><Badge tone="green"><CheckCircle2 className="h-3 w-3" /> Verified veterinarian</Badge> Licence {vet.registration}</span>} />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-3">
        <Stat icon={Activity} value={open.length} label="Current patients" tone={open.length ? "amber" : "slate"} />
        <Stat icon={CheckCircle2} value={past.length} label="Past cases" tone="blue" />
        <Stat icon={Pill} value={mine.reduce((n, c) => n + c.treatments.length, 0)} label="Treatment notes" />
      </div>
      <section className="mb-8">
        <SectionTitle count={open.length}>Patients</SectionTitle>
        {open.length === 0 ? <Empty icon={Stethoscope}>No patients right now. When an NGO hands over a rescue, it appears here instantly.</Empty> : <div className="space-y-3">{open.map((c) => <VetCase key={c.id} c={c} />)}</div>}
      </section>
      <section>
        <SectionTitle count={past.length}>Past cases</SectionTitle>
        {past.length === 0 ? <Empty>None yet.</Empty> : <Card className="space-y-1.5">{past.map((c) => <div key={c.id} className="flex items-center gap-2 text-sm"><CaseLink id={c.id} /><span className="text-ink-500">{c.species} · {c.treatments.length} note(s)</span><StatusPill status={c.status} /></div>)}</Card>}
      </section>
    </div>
  );
}

export default function VetPage() {
  return <Guard role="vet">{(orgId) => <Dashboard orgId={orgId} />}</Guard>;
}
