"use client";
import { AlertTriangle, Flame, MapPin, Radar, TrendingUp } from "lucide-react";
import { useMemo } from "react";
import { coverageGaps, dailyTrend, detectClusters, forecastHotspots } from "@/lib/insights";
import type { AppState } from "@/lib/types";
import { Alert, Badge, Card, SectionTitle } from "./ui";

const osm = (lat: number, lng: number) => `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=15/${lat}/${lng}`;

/**
 * Decision support for authorities: spot mass incidents as they form, see where demand is likely next, find
 * areas with no nearby responder, and watch response times trend. All computed from live case data.
 */
export default function AdminInsights({ state, now }: { state: AppState; now: number }) {
  const { clusters, hotspots, gaps, trend } = useMemo(() => {
    const hs = forecastHotspots(state.cases, now);
    return {
      clusters: detectClusters(state.cases, now),
      hotspots: hs,
      gaps: coverageGaps(hs, state.orgs),
      trend: dailyTrend(state.cases, now),
    };
  }, [state.cases, state.orgs, now]);

  const maxCount = Math.max(1, ...trend.map((d) => d.count));
  const maxResp = Math.max(1, ...trend.map((d) => d.avgResponseMin ?? 0));

  return (
    <section className="space-y-4">
      <SectionTitle>Insights</SectionTitle>

      {clusters.length > 0 ? (
        <div className="space-y-2">
          {clusters.map((c) => (
            <Alert key={c.id} tone="error">
              <div className="flex flex-wrap items-center gap-2 font-bold"><AlertTriangle className="h-4 w-4" /> Possible mass incident: {c.count} open reports within 2 km{c.criticalCount ? ` (${c.criticalCount} critical)` : ""}</div>
              <p className="mt-1 text-xs">
                Mostly {Object.entries(c.species).sort((a, b) => b[1] - a[1]).map(([s, n]) => `${n} ${s}`).join(", ")}. Reports like this usually mean one event (flood, fire, poisoning, accident) - coordinate it as an incident.{" "}
                <a className="font-semibold underline" target="_blank" rel="noreferrer" href={osm(c.lat, c.lng)}>View area</a>
              </p>
            </Alert>
          ))}
        </div>
      ) : (
        <Alert tone="success">No mass incidents detected. (3+ open reports within 2 km in 3 hours would raise an alert here.)</Alert>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h3 className="mb-1 flex items-center gap-2 font-bold"><Flame className="h-4 w-4 text-paw-600" /> Predicted demand - next 6 hours</h3>
          <p className="mb-3 text-xs text-ink-500">From historical cases, weighted by recency, time of day and severity. Improves as data grows.</p>
          {hotspots.length === 0 ? (
            <p className="text-sm text-ink-500">Not enough history yet.</p>
          ) : (
            <ul className="space-y-2.5">
              {hotspots.map((h, i) => (
                <li key={i} className="flex items-center gap-3 text-sm">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-paw-100 text-xs font-bold text-paw-700">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <div className="h-2 rounded-full bg-slate-100"><div className="h-2 rounded-full bg-paw-500" style={{ width: `${h.demand}%` }} /></div>
                    <div className="mt-1 text-xs text-ink-500">{h.cases} past case{h.cases === 1 ? "" : "s"} · demand index {h.demand}</div>
                  </div>
                  <a className="inline-flex items-center gap-1 text-xs font-semibold text-leaf-700 underline" target="_blank" rel="noreferrer" href={osm(h.lat, h.lng)}><MapPin className="h-3 w-3" /> map</a>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <h3 className="mb-1 flex items-center gap-2 font-bold"><Radar className="h-4 w-4 text-blue-700" /> Coverage gaps</h3>
          <p className="mb-3 text-xs text-ink-500">High-demand areas with no approved, available NGO within 6 km: where to recruit or pre-position.</p>
          {gaps.length === 0 ? (
            <p className="text-sm text-ink-500">Every predicted hotspot has an NGO nearby.</p>
          ) : (
            <ul className="space-y-2">
              {gaps.map((g, i) => (
                <li key={i} className="flex items-center justify-between gap-3 rounded-xl bg-amber-50 p-2.5 text-sm">
                  <span>Demand {g.hotspot.demand} · <b>{g.nearestNgoKm === null ? "no NGO available" : `nearest NGO ${g.nearestNgoKm.toFixed(1)} km`}</b></span>
                  <a className="text-xs font-semibold text-leaf-700 underline" target="_blank" rel="noreferrer" href={osm(g.hotspot.lat, g.hotspot.lng)}>map</a>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 font-bold"><TrendingUp className="h-4 w-4 text-leaf-700" /> Last 14 days</h3>
          <div className="flex gap-3 text-xs text-ink-500"><span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-leaf-500" /> cases</span><span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-blue-500" /> avg response (min)</span></div>
        </div>
        <div className="flex h-32 items-end gap-1.5" role="img" aria-label="Cases per day and average response time">
          {trend.map((d) => (
            <div key={d.day} className="group relative flex h-full flex-1 flex-col justify-end gap-0.5" title={`${d.day}: ${d.count} cases${d.avgResponseMin !== null ? `, ${d.avgResponseMin.toFixed(1)} min avg response` : ""}`}>
              <div className="rounded-t bg-leaf-500" style={{ height: `${(d.count / maxCount) * 70}%`, minHeight: d.count ? 3 : 0 }} />
              <div className="rounded-t bg-blue-500" style={{ height: `${((d.avgResponseMin ?? 0) / maxResp) * 28}%`, minHeight: d.avgResponseMin ? 3 : 0 }} />
            </div>
          ))}
        </div>
        <div className="mt-1 flex justify-between text-[10px] text-slate-400"><span>{trend[0]?.day}</span><span>{trend[trend.length - 1]?.day}</span></div>
        <div className="mt-3 flex flex-wrap gap-2 text-xs"><Badge tone="green">{trend.reduce((a, d) => a + d.count, 0)} cases</Badge></div>
      </Card>
    </section>
  );
}
