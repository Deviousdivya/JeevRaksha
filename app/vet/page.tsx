"use client";
import { useState } from "react";
import Guard from "@/components/Guard";
import { useStore } from "@/components/Store";
import { Btn, Card, CaseLink, Empty, PriorityBadge, StatusPill, timeAgo } from "@/components/ui";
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
        <span className="text-sm text-slate-500">{c.species} · {c.type} · {timeAgo(c.createdAt, now)} · <a className="underline" href={`/animal/${c.animalId}`}>{c.animalId}</a></span>
      </div>
      <p className="my-2 text-sm">{c.description}</p>
      {c.treatments.length > 0 && (
        <ul className="mb-3 space-y-1 rounded-lg bg-slate-50 p-3 text-sm">
          {c.treatments.map((t, i) => <li key={i}><b>{t.diagnosis}</b> - {t.treatment} · <i>{t.medicines}</i> · <span className="font-semibold">{t.recovery}</span></li>)}
        </ul>
      )}
      {c.status === "treatment" || c.status === "recovery" ? (
        <form
          className="grid gap-2 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!diagnosis.trim()) return;
            setErr("");
            void act({ action: "treatment", caseId: c.id, diagnosis, treatment, medicines, recovery }).then((r) => {
              if (!r.ok) return setErr(r.error ?? "Failed");
              setDiagnosis(""); setTreatment(""); setMedicines("");
            });
          }}
        >
          <input aria-label="Diagnosis" placeholder="Diagnosis *" value={diagnosis} onChange={(e) => setDiagnosis(e.target.value)} />
          <input aria-label="Treatment" placeholder="Treatment given" value={treatment} onChange={(e) => setTreatment(e.target.value)} />
          <input aria-label="Medicines" placeholder="Medicines & dosage" value={medicines} onChange={(e) => setMedicines(e.target.value)} />
          <select aria-label="Recovery status" value={recovery} onChange={(e) => setRecovery(e.target.value as Treatment["recovery"])}>
            {RECOVERY.map((r) => <option key={r}>{r}</option>)}
          </select>
          <div className="flex gap-2 sm:col-span-2">
            <Btn type="submit">Save note</Btn>
            {c.status === "treatment" && (
              <Btn variant="accent" disabled={!chk.ok} title={chk.reason} onClick={() => void act({ action: "advance", caseId: c.id })}>
                Move to recovery
              </Btn>
            )}
            {!chk.ok && c.status === "treatment" && <span className="self-center text-xs text-amber-700">{chk.reason}</span>}
            {err && <span role="alert" className="self-center text-xs font-medium text-red-700">{err}</span>}
          </div>
        </form>
      ) : (
        <p className="text-sm text-slate-500">Case is at stage “{c.status}”.</p>
      )}
    </Card>
  );
}

function Dashboard({ orgId }: { orgId: string }) {
  const { state } = useStore();
  const vet = state.orgs.find((o) => o.id === orgId);
  if (!vet) return <Empty>Not found.</Empty>;
  const mine = state.cases.filter((c) => c.vetId === orgId);
  const open = mine.filter((c) => c.status === "treatment" || c.status === "recovery");
  const past = mine.filter((c) => !open.includes(c));
  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl font-bold">{vet.name}</h1><p className="text-sm text-slate-500">Veterinarian dashboard · licence {vet.registration}</p></div>
      <section>
        <h2 className="mb-2 text-lg font-bold">Patients ({open.length})</h2>
        {open.length === 0 ? <Empty>No referred patients yet. When an NGO hands over a rescue, it appears here.</Empty> : <div className="space-y-3">{open.map((c) => <VetCase key={c.id} c={c} />)}</div>}
      </section>
      <section>
        <h2 className="mb-2 text-lg font-bold">Past cases ({past.length})</h2>
        {past.map((c) => <div key={c.id} className="mb-1 text-sm"><CaseLink id={c.id} /> · {c.species} · {c.treatments.length} note(s) · {c.status}</div>)}
        {past.length === 0 && <Empty>None.</Empty>}
      </section>
    </div>
  );
}

export default function VetPage() {
  return <Guard role="vet">{(orgId) => <Dashboard orgId={orgId} />}</Guard>;
}
