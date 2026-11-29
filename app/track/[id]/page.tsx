"use client";
import { Bot, Trash2 } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import Map from "@/components/Map";
import type { RouteInfo } from "@/components/MapView";
import Messages from "@/components/Messages";
import { useStore } from "@/components/Store";
import { Alert, Btn, Card, Loading, PRIORITY_HEX, PriorityBadge, SlaTimer, Stepper, formatEta, timeAgo } from "@/components/ui";
import { usePoll } from "@/components/usePoll";
import { useT } from "@/lib/i18n";
import { forgetMyCase, keyFor } from "@/lib/localCases";
import { APP_MODE } from "@/lib/mode";
import type { AiAssessment, CaseMessage } from "@/lib/types";
import type { PublicCase } from "@/lib/views";

interface Detail {
  case: PublicCase;
  private?: {
    reporterName: string;
    reporterContact: string;
    reporterEmail: string | null;
    flags: string[];
    reasons: string[];
    escalations: number;
    messages: CaseMessage[];
    ai: AiAssessment | null;
  } | null;
}

export default function Track() {
  const { id } = useParams<{ id: string }>();
  const t = useT();
  const { now, act } = useStore();
  const staff = APP_MODE === "console";
  const [eta, setEta] = useState<RouteInfo | null>(null);
  const [key, setKey] = useState<string | null>(null);
  const [erased, setErased] = useState(false);
  const { data, error, loading, reload } = usePoll<Detail>(staff ? `/api/console/cases/${id}` : `/api/reports/${id}`, 4000);

  // The private reporter key travels in the URL fragment (never sent to servers) or comes from this device's saved reports.
  useEffect(() => {
    if (staff) return;
    const m = window.location.hash.match(/k=([A-Za-z0-9_-]{8,64})/);
    setKey(m?.[1] ?? keyFor(id));
  }, [id, staff]);

  const msgPoll = usePoll<{ messages: CaseMessage[]; closed: boolean }>(!staff && key && !erased ? `/api/reports/${id}/messages?key=${encodeURIComponent(key)}` : null, 4000);

  if (loading && !data) return <Loading />;
  if (error?.status === 401) return <Card>Please <Link className="font-semibold text-leaf-700 underline" href="/login">sign in</Link> to view case details.</Card>;
  if (!data) return <Card>Case <b className="font-mono">{id}</b> was not found. Check the ID and try again.</Card>;
  const c = data.case;
  const priv = data.private;
  const enRoute = !!c.responder && c.accepted && (c.status === "assigned" || c.status === "rescue");

  async function sendReporter(text: string): Promise<string | null> {
    const r = await fetch(`/api/reports/${id}/messages`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key, text }) });
    if (r.ok) {
      await msgPoll.reload();
      return null;
    }
    return (await r.json().catch(() => ({}))).error ?? "Could not send";
  }

  async function sendStaff(text: string): Promise<string | null> {
    const r = await act({ action: "message", caseId: id, text });
    if (r.ok) await reload();
    return r.ok ? null : (r.error ?? "Could not send");
  }

  async function erase() {
    if (!key || !window.confirm(t("erase.confirm"))) return;
    const r = await fetch(`/api/reports/${id}/erase`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key }) });
    if (r.ok) {
      forgetMyCase(id);
      setErased(true);
      setKey(null);
      await reload();
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-4 lg:col-span-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-mono text-2xl font-bold">{c.id}</h1>
            <PriorityBadge p={c.priority} />
            <SlaTimer c={c} now={now} sla={c.slaMinutes} />
            <span className="inline-flex items-center gap-1 text-xs text-leaf-700"><span className="h-2 w-2 animate-pulse rounded-full bg-leaf-500" /> {t("trk.live")}</span>
          </div>
          <p className="text-sm text-slate-500">
            {c.species} · {c.type} · {timeAgo(c.createdAt, now)} {c.landmark && `· ${c.landmark}`}
          </p>
        </div>
        <Stepper status={c.status} />
        {c.escalatedToAuthority && !c.accepted && (
          <p className="rounded-lg bg-red-50 p-3 text-sm font-medium text-red-700">This case was escalated to the authorities because no NGO could respond in time.</p>
        )}
        <Card>
          <h2 className="mb-2 font-bold">{t("trk.status")}</h2>
          <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
            <dt className="text-slate-500">{t("trk.responder")}</dt>
            <dd>{c.accepted ? c.responder?.name : c.responder ? `${t("trk.waiting")} ${c.responder.name}` : "Authorities"}</dd>
            <dt className="text-slate-500">{t("trk.rescuer")}</dt><dd>{c.rescuer ?? t("trk.none")}</dd>
            <dt className="text-slate-500">{t("trk.vehicle")}</dt><dd>{c.vehicle ?? "-"}</dd>
            <dt className="text-slate-500">{t("trk.vet")}</dt><dd>{c.vet?.name ?? "-"}</dd>
            <dt className="text-slate-500">{t("trk.animalId")}</dt>
            <dd><Link className="font-mono text-leaf-700 underline" href={`/animal/${c.animalId}`}>{c.animalId}</Link></dd>
          </dl>
        </Card>
        {priv && (
          <Card className="border-amber-300 bg-amber-50">
            <h2 className="mb-1 font-bold">Reporter (staff only)</h2>
            <p className="text-sm">{priv.reporterName || "Anonymous"} · <a className="font-mono underline" href={`tel:${priv.reporterContact}`}>{priv.reporterContact || "erased"}</a>{priv.reporterEmail && <> · <a className="underline" href={`mailto:${priv.reporterEmail}`}>{priv.reporterEmail}</a></>}</p>
            {priv.flags.length > 0 && <ul className="mt-1 list-disc pl-5 text-sm text-amber-900">{priv.flags.map((f) => <li key={f}>⚑ {f}</li>)}</ul>}
            <p className="mt-2 text-xs font-semibold text-slate-600">Why this priority</p>
            <ul className="list-disc pl-5 text-xs text-slate-600">{priv.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
            {priv.ai && (
              <div className="mt-3 rounded-xl bg-white p-3 text-xs">
                <div className="mb-1 flex items-center gap-1.5 font-bold text-blue-800"><Bot className="h-3.5 w-3.5" /> AI vision review · severity {priv.ai.severity}/100 · {Math.round(priv.ai.confidence * 100)}% confidence</div>
                <p className="text-slate-700">{priv.ai.summary}</p>
                {priv.ai.injuries.length > 0 && <p className="mt-1 text-slate-600">Visible: {priv.ai.injuries.join(", ")}</p>}
              </div>
            )}
          </Card>
        )}
        <Card>
          <h2 className="mb-2 font-bold">{t("trk.reported")}</h2>
          <p className="text-sm">{c.description || "-"}</p>
        </Card>
        {!staff && key && !erased && (
          <Messages messages={msgPoll.data?.messages ?? []} viewer="reporter" onSend={sendReporter} closed={msgPoll.data?.closed || c.status === "closed"} now={now} />
        )}
        {staff && priv && <Messages messages={priv.messages} viewer="responder" onSend={sendStaff} closed={c.status === "closed"} now={now} />}
        <Card>
          <h2 className="mb-2 font-bold">{t("trk.timeline")}</h2>
          <ol className="relative space-y-3 border-l-2 border-leaf-100 pl-4">
            {[...c.timeline].reverse().map((tl, i) => (
              <li key={i}>
                <span className="absolute -left-[7px] mt-1.5 h-3 w-3 rounded-full bg-leaf-500" aria-hidden />
                <div className="text-sm font-medium">{tl.text}</div>
                <div className="text-xs text-slate-400">{new Date(tl.at).toLocaleString()} · {tl.by}</div>
              </li>
            ))}
          </ol>
        </Card>
        {!staff && key && !erased && (
          <div className="flex justify-end"><Btn variant="ghost" size="sm" onClick={erase}><Trash2 className="h-3.5 w-3.5" /> {t("erase.btn")}</Btn></div>
        )}
        {erased && <Alert tone="success">{t("erase.done")}</Alert>}
      </div>
      <div className="space-y-4">
        {enRoute && eta && (
          <div className="flex items-center gap-3 rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm">
            <span className="text-2xl" aria-hidden>🚑</span>
            <div><div className="font-bold text-blue-900">{t("trk.help", { m: formatEta(eta.durationMin) })}</div><div className="text-xs text-blue-800">{t("trk.etaSub", { km: eta.distanceKm.toFixed(1), name: c.responder?.name ?? "" })}</div></div>
          </div>
        )}
        <Map
          center={[c.lat, c.lng]}
          zoom={15}
          height={300}
          fitKey={enRoute ? `${c.id}-route` : undefined}
          route={enRoute && c.responder ? { from: [c.responder.lat, c.responder.lng], to: [c.lat, c.lng] } : null}
          onRoute={setEta}
          markers={[
            { lat: c.lat, lng: c.lng, color: PRIORITY_HEX[c.priority], pulse: c.status !== "closed", label: "Animal location", sub: c.landmark || c.species },
            ...(c.responder ? [{ kind: "org" as const, icon: "paw", lat: c.responder.lat, lng: c.responder.lng, color: "#157c52", label: c.responder.name, sub: "Rescue team" }] : []),
          ]}
        />
        <Card>
          <h2 className="mb-1 font-bold">{t("trk.advice")}</h2>
          <ul className="list-disc pl-5 text-sm text-slate-700">{c.advice.map((a) => <li key={a}>{a}</li>)}</ul>
        </Card>
        {c.photo && /* eslint-disable-next-line @next/next/no-img-element */ <img src={c.photo} alt="Reported animal" className="w-full rounded-xl" />}
      </div>
    </div>
  );
}
