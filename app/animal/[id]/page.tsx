"use client";
import { useParams } from "next/navigation";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { usePoll } from "@/components/usePoll";
import { Card, Loading, StatusPill } from "@/components/ui";
import type { PublicCase } from "@/lib/views";

export default function AnimalRecord() {
  const { id } = useParams<{ id: string }>();
  const { data, loading } = usePoll<{ case: PublicCase }>(`/api/animals/${id}`, 10000);
  const [qr, setQr] = useState("");
  useEffect(() => {
    QRCode.toDataURL(`${window.location.origin}/animal/${id}`, { width: 220, margin: 1 }).then(setQr).catch(() => setQr(""));
  }, [id]);
  if (loading && !data) return <Loading />;
  if (!data) return <Card>No record found for <b>{id}</b>.</Card>;
  const c = data.case;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Card className="flex flex-wrap items-center gap-6">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {qr && <img src={qr} alt={`QR code for ${c.animalId}`} width={140} height={140} className="rounded-lg border" />}
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Animal digital record</p>
          <h1 className="font-mono text-3xl font-bold">{c.animalId}</h1>
          <p className="mt-1 text-slate-700">{c.species[0].toUpperCase() + c.species.slice(1)} · {c.type} · <StatusPill status={c.status} /></p>
          {c.outcome && <p className="text-sm text-slate-600">Outcome: {c.outcome === "release" ? "Released back to habitat" : "Placed in shelter"}</p>}
          <p className="mt-1 text-xs text-slate-500">Scan to open this record. Reporter details are never shown here.</p>
        </div>
      </Card>
      <Card>
        <h2 className="mb-2 font-bold">Rescue history</h2>
        <p className="mb-2 text-sm text-slate-600">{c.description}</p>
        <ol className="space-y-1 border-l-2 border-leaf-100 pl-4 text-sm">
          {c.timeline.map((t, i) => <li key={i}><span className="text-slate-400">{new Date(t.at).toLocaleString()}</span> - {t.text}</li>)}
        </ol>
      </Card>
      <Card>
        <h2 className="mb-2 font-bold">Treatment history {c.vet && <span className="text-sm font-normal text-slate-500">· {c.vet.name}</span>}</h2>
        {c.treatments.length === 0 ? <p className="text-sm text-slate-500">No treatment recorded.</p> : (
          <ul className="space-y-3">
            {c.treatments.map((t, i) => (
              <li key={i} className="rounded-lg bg-slate-50 p-3 text-sm">
                <div className="text-xs text-slate-400">{new Date(t.at).toLocaleString()} · recovery: <b>{t.recovery}</b></div>
                <div><b>Diagnosis:</b> {t.diagnosis}</div>
                <div><b>Treatment:</b> {t.treatment}</div>
                <div><b>Medicines:</b> {t.medicines}</div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
