"use client";
import { ChevronRight, History } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Btn, Card, StatusPill } from "@/components/ui";
import { useT } from "@/lib/i18n";
import { getMyCases, QUEUE_EVENT, type MyCase } from "@/lib/localCases";
import type { CaseStatus } from "@/lib/types";

function MyCaseRow({ c }: { c: MyCase }) {
  const [status, setStatus] = useState<CaseStatus | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`/api/reports/${c.id}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => live && d && setStatus(d.case.status))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [c.id]);
  return (
    <Link href={`/track/${c.id}#k=${c.key}`} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 hover:border-leaf-400 hover:bg-leaf-50">
      <div className="min-w-0 flex-1">
        <div className="font-mono text-sm font-bold">{c.id}</div>
        <div className="text-xs capitalize text-ink-500">{c.species} · {new Date(c.at).toLocaleString()}</div>
      </div>
      {status && <StatusPill status={status} />}
      <ChevronRight className="h-4 w-4 text-slate-400" />
    </Link>
  );
}

export default function TrackIndex() {
  const t = useT();
  const router = useRouter();
  const [id, setId] = useState("");
  const [mine, setMine] = useState<MyCase[]>([]);
  useEffect(() => {
    const load = () => setMine(getMyCases());
    load();
    window.addEventListener(QUEUE_EVENT, load);
    return () => window.removeEventListener(QUEUE_EVENT, load);
  }, []);
  return (
    <div className="mx-auto max-w-md space-y-6">
      <Card>
        <h1 className="text-2xl font-bold">{t("trk.title")}</h1>
        <p className="mb-4 mt-1 text-sm text-slate-600">{t("trk.desc")}</p>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (id.trim()) router.push(`/track/${encodeURIComponent(id.trim().toUpperCase())}`);
          }}
        >
          <input aria-label="Case ID" value={id} onChange={(e) => setId(e.target.value)} placeholder="JR-XXXXXX" maxLength={20} className="font-mono" />
          <Btn type="submit">{t("trk.title")}</Btn>
        </form>
      </Card>
      <section>
        <h2 className="mb-2 flex items-center gap-2 font-bold"><History className="h-4 w-4 text-leaf-700" /> {t("trk.mine")}</h2>
        {mine.length === 0 ? <p className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-sm text-ink-500">{t("trk.noneMine")}</p> : <div className="space-y-2">{mine.map((c) => <MyCaseRow key={c.id} c={c} />)}</div>}
      </section>
    </div>
  );
}
