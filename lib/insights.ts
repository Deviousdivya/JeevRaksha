import { haversineKm } from "./geo.ts";
import type { Case, Org } from "./types.ts";

export interface Cluster {
  id: string;
  lat: number;
  lng: number;
  count: number;
  caseIds: string[];
  species: Record<string, number>;
  since: number;
  criticalCount: number;
}

/**
 * Mass-incident detection. Several open reports close together in a short window usually mean ONE event
 * (flood, fire, poisoning, accident, culling) rather than unrelated cases - authorities should coordinate it
 * as an incident, not as N separate tickets. Single-linkage clustering by distance over recent open cases.
 */
export function detectClusters(
  cases: Case[],
  now: number,
  opts: { radiusKm?: number; windowMs?: number; minCount?: number } = {},
): Cluster[] {
  const radiusKm = opts.radiusKm ?? 2;
  const windowMs = opts.windowMs ?? 3 * 3600_000;
  const minCount = opts.minCount ?? 3;
  const pool = cases.filter((c) => c.status !== "closed" && now - c.createdAt <= windowMs);
  const parent = pool.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < pool.length; i++) {
    for (let j = i + 1; j < pool.length; j++) {
      if (haversineKm(pool[i].lat, pool[i].lng, pool[j].lat, pool[j].lng) <= radiusKm) parent[find(i)] = find(j);
    }
  }
  const groups = new Map<number, Case[]>();
  pool.forEach((c, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), c]));
  return [...groups.values()]
    .filter((g) => g.length >= minCount)
    .map((g) => {
      const species: Record<string, number> = {};
      for (const c of g) species[c.species] = (species[c.species] ?? 0) + 1;
      return {
        id: g.map((c) => c.id).sort()[0],
        lat: g.reduce((a, c) => a + c.lat, 0) / g.length,
        lng: g.reduce((a, c) => a + c.lng, 0) / g.length,
        count: g.length,
        caseIds: g.map((c) => c.id),
        species,
        since: Math.min(...g.map((c) => c.createdAt)),
        criticalCount: g.filter((c) => c.priority === "critical").length,
      };
    })
    .sort((a, b) => b.count - a.count);
}

export interface Hotspot {
  lat: number;
  lng: number;
  /** 0-100, relative to the busiest cell */
  demand: number;
  cases: number;
}

const CELL = 0.015; // ~1.6 km
const PRIORITY_W = { critical: 2, high: 1.5, medium: 1, low: 0.8 } as const;

/**
 * Predictive demand: where are rescues likely to be needed in the next few hours? Historical cases are
 * bucketed into ~1.6 km cells and weighted by how RECENT they are (14-day half-life), how close their
 * time-of-day is to the forecast window (a smooth bump, so evening incidents predict evening demand), and
 * severity. Simple, explainable, and cheap - it improves automatically as real data accumulates.
 */
export function forecastHotspots(cases: Case[], now: number, opts: { horizonHours?: number; tzOffsetMin?: number; top?: number } = {}): Hotspot[] {
  const horizon = opts.horizonHours ?? 6;
  const tz = (opts.tzOffsetMin ?? 330) * 60_000;
  const hourOf = (t: number) => new Date(t + tz).getUTCHours() + new Date(t + tz).getUTCMinutes() / 60;
  const target = hourOf(now + (horizon / 2) * 3600_000);
  const cells = new Map<string, { score: number; n: number; lat: number; lng: number }>();
  for (const c of cases) {
    const ageDays = Math.max(0, (now - c.createdAt) / 86_400_000);
    const recency = Math.pow(0.5, ageDays / 14);
    const d = Math.abs(hourOf(c.createdAt) - target);
    const circ = Math.min(d, 24 - d);
    const tod = 0.15 + 0.85 * Math.exp(-(circ * circ) / (2 * 3 * 3));
    const w = recency * tod * PRIORITY_W[c.priority];
    const key = `${Math.round(c.lat / CELL)},${Math.round(c.lng / CELL)}`;
    const cell = cells.get(key) ?? { score: 0, n: 0, lat: 0, lng: 0 };
    cell.score += w;
    cell.n += 1;
    cell.lat += c.lat;
    cell.lng += c.lng;
    cells.set(key, cell);
  }
  const arr = [...cells.values()].map((c) => ({ lat: c.lat / c.n, lng: c.lng / c.n, raw: c.score, cases: c.n }));
  const max = Math.max(0.0001, ...arr.map((a) => a.raw));
  return arr
    .map((a) => ({ lat: a.lat, lng: a.lng, cases: a.cases, demand: Math.round((a.raw / max) * 100) }))
    .sort((a, b) => b.demand - a.demand)
    .slice(0, opts.top ?? 5);
}

export interface CoverageGap {
  hotspot: Hotspot;
  /** km to the nearest available, approved NGO, or null when none exists */
  nearestNgoKm: number | null;
}

/** High-demand areas that no approved, available NGO is close to: where to recruit or pre-position. */
export function coverageGaps(hotspots: Hotspot[], orgs: Org[], thresholdKm = 6): CoverageGap[] {
  const ngos = orgs.filter((o) => o.kind === "ngo" && o.verified && o.available);
  return hotspots
    .filter((h) => h.demand >= 30)
    .map((h) => ({
      hotspot: h,
      nearestNgoKm: ngos.length ? Math.min(...ngos.map((o) => haversineKm(h.lat, h.lng, o.lat, o.lng))) : null,
    }))
    .filter((g) => g.nearestNgoKm === null || g.nearestNgoKm > thresholdKm);
}

export interface DayStat {
  day: string;
  count: number;
  avgResponseMin: number | null;
}

/** Cases per day and mean time-to-first-response over the last `days` days (oldest first). */
export function dailyTrend(cases: Case[], now: number, days = 14, tzOffsetMin = 330): DayStat[] {
  const tz = tzOffsetMin * 60_000;
  const dayStart = (t: number) => Math.floor((t + tz) / 86_400_000);
  const today = dayStart(now);
  const out: DayStat[] = [];
  for (let d = today - days + 1; d <= today; d++) {
    const inDay = cases.filter((c) => dayStart(c.createdAt) === d);
    const resp = inDay.filter((c) => c.firstResponseAt).map((c) => (c.firstResponseAt! - c.createdAt) / 60000);
    out.push({
      day: new Date(d * 86_400_000).toISOString().slice(5, 10),
      count: inDay.length,
      avgResponseMin: resp.length ? resp.reduce((a, b) => a + b, 0) / resp.length : null,
    });
  }
  return out;
}
