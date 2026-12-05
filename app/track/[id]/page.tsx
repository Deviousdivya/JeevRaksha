"use client";
import { Bot, CheckCircle2, Circle, ClipboardPlus, Navigation, Pill, Stethoscope, Trash2 } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import Map from "@/components/Map";
import type { RouteInfo } from "@/components/MapView";
import HelpPanel from "@/components/HelpPanel";
import Messages from "@/components/Messages";
import { useStore } from "@/components/Store";
import { Alert, Badge, Btn, Card, Loading, PRIORITY_HEX, PriorityBadge, SlaTimer, Stepper, formatEta, timeAgo } from "@/components/ui";
import { usePoll } from "@/components/usePoll";
import { useT } from "@/lib/i18n";
import { forgetMyCase, keyFor } from "@/lib/localCases";
import { APP_MODE } from "@/lib/mode";
import type { AiAssessment, CaseMessage } from "@/lib/types";
import type { PublicCase } from "@/lib/views";

interface Detail {
  case: PublicCase;
  exact?: boolean;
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

const STALE_MS = 90_000;
const r3 = (n: number) => Math.round(n * 1000) / 1000;

export default function Track() {
  const { id } = useParams<{ id: string }>();
  const t = useT();
  const { now, act } = useStore();
  const staff = APP_MODE === "console";
  const [eta, setEta] = useState<RouteInfo | null>(null);
  const [key, setKey] = useState<string | null>(null);
  const [erased, setErased] = useState(false);
  const url = staff ? `/api/console/cases/${id}` : key ? `/api/reports/${id}?key=${encodeURIComponent(key)}` : `/api/reports/${id}`;
  const { data, error, loading, reload } = usePoll<Detail>(url, 3000);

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
  const trip = c.trip;
  const live = c.live;
  const liveFresh = !!live && now - live.at < STALE_MS;
  const exact = !!live?.exact;
  const onScene = !!trip?.arrivedAt || !!trip?.reachedAnimalAt;
  const vol = c.volunteer && c.volunteer.status !== "helped" && c.status !== "closed" && !c.accepted ? c.volunteer : undefined;
  const inField = (!!c.responder && c.accepted && (c.status === "assigned" || c.status === "rescue")) || !!vol;
  const waitingForHelp = !c.accepted && !c.volunteer && c.status === "reported" && (c.escalatedToAuthority || !!c.broadcast || now - c.createdAt > 5 * 60_000);
  // Route from the rescuer's REAL position when they share it; otherwise an estimate from their base.
  const routeFrom: [number, number] | null = inField && !onScene ? (live && trip?.active ? [r3(live.lat), r3(live.lng)] : c.responder && !vol ? [c.responder.lat, c.responder.lng] : null) : null;
  const liveRoute = !!(live && trip?.active);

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

  // ---- the one-line "where are we now" banner ----
  const who = c.responder?.name ?? "";
  const latest = c.treatments[c.treatments.length - 1];
  let banner: { tone: "blue" | "green" | "amber" | "slate"; text: string; sub?: string } | null = null;
  if (c.status === "closed") banner = { tone: "slate", text: t("trk.j.done") };
  else if (c.status === "recovery") banner = { tone: "green", text: t("trk.j.recovery"), sub: latest ? `${t("trk.recov")}: ${latest.recovery}` : undefined };
  else if (c.status === "shelter") banner = { tone: "green", text: t("stage.shelter") };
  else if (c.status === "treatment") banner = { tone: "green", text: c.receivedAt ? t("trk.j.received", { vet: c.vet?.name ?? "" }) : t("trk.j.care", { vet: c.vet?.name ?? "" }), sub: latest ? `${t("trk.recov")}: ${latest.recovery}` : undefined };
  else if (c.volunteer && !c.accepted) {
    const name = c.volunteer.firstName;
    if (c.volunteer.status === "helped") banner = { tone: "green", text: t("trk.j.volhelped", { name }), sub: c.volunteer.note };
    else if (trip?.reachedAnimalAt || c.volunteer.status === "on_scene") banner = { tone: "green", text: t("trk.j.with") };
    else if (trip?.arrivedAt) banner = { tone: "green", text: t("trk.j.arrived") };
    else if (c.volunteer.status === "en_route") banner = { tone: "blue", text: t("trk.j.enroute", { name }), sub: eta ? t("trk.help", { m: formatEta(eta.durationMin) }) : undefined };
    else banner = { tone: "blue", text: t("trk.j.vol", { name }) };
  } else if (trip?.reachedAnimalAt) banner = { tone: "green", text: t("trk.j.with") };
  else if (trip?.arrivedAt) banner = { tone: "green", text: t("trk.j.arrived") };
  else if (c.status === "rescue" || (c.accepted && trip?.active)) banner = { tone: "blue", text: t("trk.j.enroute", { name: who }), sub: eta ? t("trk.help", { m: formatEta(eta.durationMin) }) : undefined };
  else if (c.accepted) banner = { tone: "blue", text: t("trk.j.assigned", { name: who }) };
  else banner = { tone: "amber", text: t("trk.j.waiting") };

  const journey = [
    { label: t("trk.s1"), at: trip?.startedAt },
    { label: t("trk.s2"), at: trip?.arrivedAt },
    { label: t("trk.s3"), at: trip?.reachedAnimalAt },
    { label: t("trk.s4"), at: c.receivedAt },
  ];
  const tone = { blue: "border-blue-200 bg-blue-50 text-blue-900", green: "border-leaf-200 bg-leaf-50 text-leaf-900", amber: "border-amber-200 bg-amber-50 text-amber-900", slate: "border-slate-200 bg-slate-50 text-slate-800" }[banner.tone];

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

        <div className={`rounded-2xl border p-4 ${tone}`} role="status" aria-live="polite">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/70">
              {c.status === "treatment" || c.status === "recovery" ? <Stethoscope className="h-5 w-5" /> : <Navigation className="h-5 w-5" />}
            </span>
            <div className="min-w-0">
              <div className="text-base font-bold">{banner.text}</div>
              {banner.sub && <div className="text-sm opacity-90">{banner.sub}</div>}
              {liveFresh && inField && !onScene && live && <div className="mt-0.5 text-xs opacity-80">{t("trk.updated", { t: timeAgo(live.at, now) })}{!exact ? ` · ${t("trk.blurred")}` : ""}</div>}
              {trip?.active && live && !liveFresh && <div className="mt-0.5 text-xs opacity-80">{t("trk.updated", { t: timeAgo(live.at, now) })}</div>}
            </div>
          </div>
        </div>

        <Stepper status={c.status} />

        {trip && (
          <Card className="!p-4">
            <ol className="grid gap-3 sm:grid-cols-4">
              {journey.map((j) => (
                <li key={j.label} className="flex items-start gap-2 text-sm">
                  {j.at ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-leaf-600" /> : <Circle className="mt-0.5 h-4 w-4 shrink-0 text-slate-300" />}
                  <span><span className={j.at ? "font-semibold" : "text-slate-400"}>{j.label}</span>{j.at && <span className="block text-xs text-ink-500">{new Date(j.at).toLocaleTimeString()}</span>}</span>
                </li>
              ))}
            </ol>
          </Card>
        )}

        {waitingForHelp && !staff && <HelpPanel c={c} reporterKey={key} onChanged={() => void reload()} />}
        {c.volunteer?.status === "helped" && !c.accepted && c.status !== "closed" && !staff && key && <HelpPanel c={c} reporterKey={key} onChanged={() => void reload()} />}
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

        {(c.treatments.length > 0 || c.status === "treatment" || c.status === "recovery") && (
          <Card>
            <h2 className="mb-3 flex items-center gap-2 font-bold"><ClipboardPlus className="h-4 w-4 text-leaf-700" /> {t("trk.care")}{c.vet && <span className="text-sm font-normal text-ink-500">· {c.vet.name}</span>}</h2>
            {c.treatments.length === 0 ? (
              <p className="text-sm text-ink-500">{t("trk.care.none")}</p>
            ) : (
              <ul className="space-y-3">
                {[...c.treatments].reverse().map((tr, i) => (
                  <li key={i} className="rounded-xl bg-slate-50 p-3 text-sm">
                    <div className="mb-1.5 flex flex-wrap items-center gap-2 text-xs text-ink-500">
                      {new Date(tr.at).toLocaleString()}
                      <Badge tone={tr.recovery === "critical" ? "red" : tr.recovery === "recovered" ? "green" : "amber"}>{t("trk.recov")}: {tr.recovery}</Badge>
                    </div>
                    <div><b>{t("trk.diag")}:</b> {tr.diagnosis}</div>
                    {tr.treatment && <div><b>{t("trk.treat")}:</b> {tr.treatment}</div>}
                    {tr.medicines && <div className="flex items-start gap-1.5"><Pill className="mt-0.5 h-3.5 w-3.5 shrink-0 text-leaf-700" /><span><b>{t("trk.meds")}:</b> {tr.medicines}</span></div>}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}

        {priv && (priv.reporterName || priv.reporterContact || priv.flags.length > 0 || priv.reasons.length > 0) && (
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

      <div className="space-y-4 lg:sticky lg:top-24 lg:self-start">
        {routeFrom && eta && (
          <div className="flex items-center gap-3 rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm">
            <span className="text-2xl" aria-hidden>🚑</span>
            <div>
              <div className="font-bold text-blue-900">{t("trk.help", { m: formatEta(eta.durationMin) })}</div>
              <div className="text-xs text-blue-800">{t("trk.etaSub", { km: eta.distanceKm.toFixed(1), name: liveRoute ? "the rescuer" : (c.responder?.name ?? "") })}</div>
              {!liveRoute && <div className="mt-0.5 text-[11px] text-blue-700">{t("trk.estimated")}</div>}
            </div>
          </div>
        )}
        <Map
          center={[c.lat, c.lng]}
          zoom={15}
          height={340}
          fitKey={routeFrom ? `${c.id}-route` : undefined}
          route={routeFrom ? { from: routeFrom, to: [c.lat, c.lng] } : null}
          onRoute={setEta}
          liveMarker={live && trip?.active && inField ? { lat: live.lat, lng: live.lng, label: "Rescuer (live)", stale: !liveFresh } : null}
          trail={live?.exact ? c.trail : undefined}
          markers={[
            { lat: c.lat, lng: c.lng, color: PRIORITY_HEX[c.priority], pulse: c.status !== "closed", label: "Animal location", sub: c.landmark || c.species },
            ...(c.responder && !vol && !(live && trip?.active) ? [{ kind: "org" as const, icon: "paw", lat: c.responder.lat, lng: c.responder.lng, color: "#157c52", label: c.responder.name, sub: "Rescue team base" }] : []),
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
