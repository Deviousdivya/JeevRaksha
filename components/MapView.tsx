"use client";
import * as maplibregl from "maplibre-gl";
import { useEffect, useRef, useState } from "react";

export interface MapMarker {
  lat: number;
  lng: number;
  color: string;
  label?: string;
  sub?: string;
  href?: string;
  /** "case" = teardrop pin (animal), "org" = rounded badge (responder) */
  kind?: "case" | "org";
  icon?: string;
  pulse?: boolean;
  /** legacy alias for kind: "org" */
  square?: boolean;
}

export interface RouteInfo {
  distanceKm: number;
  durationMin: number;
}

interface Props {
  center: [number, number];
  zoom?: number;
  markers?: MapMarker[];
  height?: number;
  /** draggable "location" pin; tap/click the map or drag the pin to move it */
  pick?: { lat: number; lng: number } | null;
  onPick?: (lat: number, lng: number) => void;
  /** GPS accuracy circle */
  accuracy?: { lat: number; lng: number; meters: number } | null;
  /** weighted points rendered as a real heatmap */
  heat?: { lat: number; lng: number; weight: number }[];
  /** driving route between two points (fetched through /api/geo/route) */
  route?: { from: [number, number]; to: [number, number] } | null;
  onRoute?: (r: RouteInfo | null) => void;
  /** zoom to show all markers; re-fits whenever this key changes */
  fitKey?: string;
  /** the responder's live position; updated in place so it glides along the road */
  liveMarker?: { lat: number; lng: number; label?: string; stale?: boolean } | null;
  /** breadcrumb trail of where the responder has been: [lat, lng][] */
  trail?: [number, number][];
}

// Tile decoding runs in a worker served as a static file (see scripts/copy-maplibre-worker.mjs).
if (typeof window !== "undefined") maplibregl.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");

const STREETS = "https://tiles.openfreemap.org/styles/liberty";
const SATELLITE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    imagery: {
      type: "raster",
      tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"],
      tileSize: 256,
      maxzoom: 19,
      attribution: "Imagery © Esri, Maxar, Earthstar Geographics",
    },
    places: {
      type: "raster",
      tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}"],
      tileSize: 256,
      maxzoom: 19,
    },
  },
  layers: [
    { id: "imagery", type: "raster", source: "imagery" },
    { id: "places", type: "raster", source: "places" },
  ],
};

const empty = { type: "FeatureCollection", features: [] } as GeoJSON.FeatureCollection;

function circlePolygon(lat: number, lng: number, meters: number): GeoJSON.Feature<GeoJSON.Polygon> {
  const pts: [number, number][] = [];
  const dLat = meters / 111_320;
  const dLng = meters / (111_320 * Math.cos((lat * Math.PI) / 180));
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * 2 * Math.PI;
    pts.push([lng + dLng * Math.cos(a), lat + dLat * Math.sin(a)]);
  }
  return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [pts] } };
}

const svg = (inner: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
const ICONS: Record<string, string> = {
  paw: svg(`<circle cx="11" cy="4" r="2"/><circle cx="18" cy="8" r="2"/><circle cx="20" cy="16" r="2"/><path d="M9 10a5 5 0 0 1 5 5v3.5a3.5 3.5 0 0 1-6.84 1.045Q6.52 17.48 4.46 16.84A3.5 3.5 0 0 1 5.5 10Z"/>`),
  vet: svg(`<path d="M11 2v2"/><path d="M5 2v2"/><path d="M5 3H4a2 2 0 0 0-2 2v4a6 6 0 0 0 12 0V5a2 2 0 0 0-2-2h-1"/><path d="M8 15a6 6 0 0 0 12 0v-3"/><circle cx="20" cy="10" r="2"/>`),
  home: svg(`<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>`),
  van: svg(`<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>`),
  gov: svg(`<line x1="3" x2="21" y1="22" y2="22"/><line x1="6" x2="6" y1="18" y2="11"/><line x1="10" x2="10" y1="18" y2="11"/><line x1="14" x2="14" y1="18" y2="11"/><line x1="18" x2="18" y1="18" y2="11"/><polygon points="12 2 20 7 4 7"/>`),
};

function pinElement(m: MapMarker): HTMLElement {
  const el = document.createElement("div");
  const org = (m.kind ?? (m.square ? "org" : "case")) === "org";
  if (org) {
    el.className = "jr-org";
    el.style.borderColor = m.color;
    el.style.color = m.color;
    el.innerHTML = ICONS[m.icon ?? "paw"] ?? ICONS.paw;
  } else {
    el.className = "jr-pin";
    el.innerHTML = `<svg width="30" height="40" viewBox="0 0 30 40" aria-hidden="true"><ellipse cx="15" cy="37" rx="6" ry="2.2" fill="rgba(0,0,0,.25)"/><path d="M15 36C15 36 28 24 28 14a13 13 0 0 0-26 0c0 10 13 22 13 22Z" fill="${m.color}" stroke="#fff" stroke-width="2"/><circle cx="15" cy="14" r="5" fill="#fff"/></svg>`;
    if (m.pulse) {
      const ring = document.createElement("span");
      ring.className = "jr-pulse";
      ring.style.background = m.color;
      el.prepend(ring);
    }
  }
  if (m.label) el.setAttribute("aria-label", m.label);
  el.setAttribute("role", "img");
  return el;
}

function popupNode(m: MapMarker): HTMLElement {
  const box = document.createElement("div");
  box.className = "jr-popup";
  const t = document.createElement("div");
  t.className = "jr-popup-title";
  t.textContent = m.label ?? "";
  box.appendChild(t);
  if (m.sub) {
    const s = document.createElement("div");
    s.className = "jr-popup-sub";
    s.textContent = m.sub;
    box.appendChild(s);
  }
  if (m.href && m.href.startsWith("/")) {
    const a = document.createElement("a");
    a.href = m.href;
    a.className = "jr-popup-link";
    a.textContent = "View details →";
    box.appendChild(a);
  }
  return box;
}

class StyleToggle implements maplibregl.IControl {
  private el?: HTMLElement;
  constructor(private onToggle: () => "map" | "satellite") {}
  onAdd() {
    const wrap = document.createElement("div");
    wrap.className = "maplibregl-ctrl maplibregl-ctrl-group";
    const b = document.createElement("button");
    b.type = "button";
    b.className = "jr-style-btn";
    b.textContent = "Satellite";
    b.title = "Switch between map and satellite imagery";
    b.onclick = () => {
      b.textContent = this.onToggle() === "map" ? "Satellite" : "Map";
    };
    wrap.appendChild(b);
    this.el = wrap;
    return wrap;
  }
  onRemove() {
    this.el?.remove();
  }
}

export default function MapView({
  center,
  zoom = 12,
  markers = [],
  height = 320,
  pick,
  onPick,
  accuracy,
  heat = [],
  route,
  onRoute,
  fitKey,
  liveMarker,
  trail,
}: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const map = useRef<maplibregl.Map | null>(null);
  const pins = useRef<maplibregl.Marker[]>([]);
  const pickPin = useRef<maplibregl.Marker | null>(null);
  const routeData = useRef<GeoJSON.FeatureCollection>(empty);
  const latest = useRef({ heat, accuracy, onPick, onRoute, markers });
  latest.current = { heat, accuracy, onPick, onRoute, markers };
  const fitted = useRef<string | null>(null);
  const trailData = useRef<GeoJSON.FeatureCollection>(empty);
  const livePin = useRef<maplibregl.Marker | null>(null);
  const routeFitted = useRef(false);
  const liveSeen = useRef(false);

  /** (Re)create overlay sources/layers. Called on every style load because switching basemaps wipes them. */
  function syncOverlays() {
    const m = map.current;
    if (!m) return;
    try {
      if (!m.getStyle()) return;
      applyOverlays(m);
    } catch {
      /* style still loading: the style.load handler calls us again */
    }
  }

  function applyOverlays(m: maplibregl.Map) {
    const { heat: h, accuracy: a } = latest.current;
    const heatData: GeoJSON.FeatureCollection = {
      type: "FeatureCollection",
      features: h.map((p) => ({ type: "Feature", properties: { w: p.weight }, geometry: { type: "Point", coordinates: [p.lng, p.lat] } })),
    };
    const accData: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: a ? [circlePolygon(a.lat, a.lng, a.meters)] : [] };

    const upsert = (id: string, data: GeoJSON.FeatureCollection, layers: maplibregl.LayerSpecification[]) => {
      const src = m.getSource(id) as maplibregl.GeoJSONSource | undefined;
      if (src) return src.setData(data);
      m.addSource(id, { type: "geojson", data });
      layers.forEach((l) => m.addLayer(l));
    };
    upsert("jr-heat", heatData, [
      {
        id: "jr-heat",
        type: "heatmap",
        source: "jr-heat",
        paint: {
          "heatmap-weight": ["get", "w"],
          "heatmap-intensity": 0.8,
          "heatmap-radius": 38,
          "heatmap-opacity": 0.65,
          "heatmap-color": ["interpolate", ["linear"], ["heatmap-density"], 0, "rgba(255,200,0,0)", 0.25, "rgba(255,200,0,.55)", 0.5, "rgba(255,120,0,.75)", 0.8, "rgba(220,38,38,.85)", 1, "rgba(153,27,27,.95)"],
        },
      },
    ]);
    upsert("jr-acc", accData, [
      { id: "jr-acc-fill", type: "fill", source: "jr-acc", paint: { "fill-color": "#1a73e8", "fill-opacity": 0.15 } },
      { id: "jr-acc-line", type: "line", source: "jr-acc", paint: { "line-color": "#1a73e8", "line-width": 1.5, "line-opacity": 0.6 } },
    ]);
    upsert("jr-trail", trailData.current, [
      { id: "jr-trail-line", type: "line", source: "jr-trail", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#0b57d0", "line-width": 3, "line-opacity": 0.55, "line-dasharray": [1.5, 1.5] } },
    ]);
    upsert("jr-route", routeData.current, [
      { id: "jr-route-casing", type: "line", source: "jr-route", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#ffffff", "line-width": 9 } },
      { id: "jr-route-line", type: "line", source: "jr-route", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#1a73e8", "line-width": 5 } },
    ]);
  }

  // ---- create the map once ----
  useEffect(() => {
    if (!box.current) return;
    let style: "map" | "satellite" = "map";
    let m: maplibregl.Map;
    try {
      m = new maplibregl.Map({
        container: box.current,
        style: STREETS,
        center: [center[1], center[0]],
        zoom,
        attributionControl: { compact: true },
        cooperativeGestures: true,
      });
    } catch {
      // WebGL2 unavailable (hardware acceleration off, remote desktop, blocklisted GPU): degrade instead of crashing the page.
      setFailed(true);
      return;
    }
    map.current = m;
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    m.addControl(new maplibregl.FullscreenControl(), "top-right");
    m.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-left");
    m.addControl(
      new StyleToggle(() => {
        style = style === "map" ? "satellite" : "map";
        m.setStyle(style === "map" ? STREETS : SATELLITE);
        return style;
      }),
      "top-left",
    );
    m.on("style.load", syncOverlays);
    m.on("load", () => {
      syncOverlays();
      // Some GPUs / compositors only present the first frame after the next repaint; request one once settled.
      m.once("idle", () => m.triggerRepaint());
    });
    m.on("click", (e) => latest.current.onPick?.(e.lngLat.lat, e.lngLat.lng));
    const ro = new ResizeObserver(() => m.resize());
    ro.observe(box.current);
    return () => {
      ro.disconnect();
      pins.current.forEach((p) => p.remove());
      pins.current = [];
      pickPin.current?.remove();
      pickPin.current = null;
      livePin.current?.remove();
      livePin.current = null;
      m.remove();
      map.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Parents re-render every second (countdown timers) and rebuild these arrays each time, so effects are
  // keyed on content, not identity - otherwise pins would be torn down and popups closed every tick.
  const markersKey = JSON.stringify(markers);
  const heatKey = JSON.stringify(heat);
  const accKey = JSON.stringify(accuracy ?? null);
  const pickKey = pick ? `${pick.lat},${pick.lng}` : "";

  // ---- markers ----
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    pins.current.forEach((p) => p.remove());
    pins.current = markers.map((mk) => {
      const org = (mk.kind ?? (mk.square ? "org" : "case")) === "org";
      const marker = new maplibregl.Marker({ element: pinElement(mk), anchor: org ? "center" : "bottom" }).setLngLat([mk.lng, mk.lat]);
      if (mk.label) marker.setPopup(new maplibregl.Popup({ offset: org ? 18 : 34, closeButton: false, maxWidth: "240px" }).setDOMContent(popupNode(mk)));
      return marker.addTo(m);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [markersKey]);

  // ---- draggable location pin ----
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (!pick) {
      pickPin.current?.remove();
      pickPin.current = null;
      return;
    }
    if (!pickPin.current) {
      const el = pinElement({ lat: 0, lng: 0, color: "#1d6a47", label: "Selected location", pulse: true });
      const p = new maplibregl.Marker({ element: el, anchor: "bottom", draggable: true }).setLngLat([pick.lng, pick.lat]).addTo(m);
      p.on("dragend", () => {
        const ll = p.getLngLat();
        latest.current.onPick?.(ll.lat, ll.lng);
      });
      pickPin.current = p;
    } else {
      pickPin.current.setLngLat([pick.lng, pick.lat]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickKey]);

  // ---- heat + accuracy overlays ----
  useEffect(() => {
    syncOverlays();
  }, [heatKey, accKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- camera: fit to markers, otherwise follow `center` ----
  const key = fitKey ?? "";
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    let pts: [number, number][] = markers.map((x) => [x.lng, x.lat]);
    if (pick) pts.push([pick.lng, pick.lat]);
    // Robust fit: with enough points, ignore stragglers far from the cluster so one stray pin can't zoom the map out to a continent.
    if (pts.length >= 5) {
      const med = (v: number[]) => [...v].sort((p, q) => p - q)[Math.floor(v.length / 2)];
      const cx = med(pts.map((p) => p[0]));
      const cy = med(pts.map((p) => p[1]));
      const dist = (p: [number, number]) => Math.hypot((p[0] - cx) * Math.cos((cy * Math.PI) / 180), p[1] - cy) * 111;
      const limit = Math.max(60, med(pts.map(dist)) * 4);
      const kept = pts.filter((p) => dist(p) <= limit);
      if (kept.length >= 2) pts = kept;
    }
    if (fitKey !== undefined && pts.length > 1) {
      if (fitted.current === key) return;
      fitted.current = key;
      const b = new maplibregl.LngLatBounds(pts[0], pts[0]);
      pts.forEach((p) => b.extend(p));
      m.fitBounds(b, { padding: 60, maxZoom: 15, duration: 600 });
    } else {
      m.easeTo({ center: [center[1], center[0]], zoom, duration: 600 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [center[0], center[1], key, markers.length, pickKey]);

  // ---- live responder marker + trail: updated in place so the marker glides instead of flickering ----
  const liveKey = liveMarker ? `${liveMarker.lat},${liveMarker.lng},${liveMarker.stale ? 1 : 0}` : "";
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (!liveMarker) {
      livePin.current?.remove();
      livePin.current = null;
      liveSeen.current = false;
      return;
    }
    if (!livePin.current) {
      const el = document.createElement("div");
      el.className = "jr-live";
      el.setAttribute("role", "img");
      el.innerHTML = `<span class="jr-live-ring"></span><span class="jr-live-core">${ICONS.van}</span>`;
      livePin.current = new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat([liveMarker.lng, liveMarker.lat]).addTo(m);
    } else {
      livePin.current.setLngLat([liveMarker.lng, liveMarker.lat]);
    }
    // Keep the responder and the animal in view: re-frame when the responder first appears or drifts off-screen.
    const here: [number, number] = [liveMarker.lng, liveMarker.lat];
    if (!liveSeen.current || !m.getBounds().contains(here)) {
      liveSeen.current = true;
      const b = new maplibregl.LngLatBounds(here, here);
      for (const x of latest.current.markers) if ((x.kind ?? (x.square ? "org" : "case")) === "case") b.extend([x.lng, x.lat]);
      m.fitBounds(b, { padding: 90, maxZoom: 16, duration: 700 });
    }
    const el = livePin.current.getElement();
    el.classList.toggle("jr-live-stale", !!liveMarker.stale);
    el.setAttribute("aria-label", liveMarker.label ?? "Rescuer");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveKey]);

  const trailKey = trail && trail.length ? `${trail.length}:${trail[trail.length - 1].join(",")}` : "";
  useEffect(() => {
    trailData.current =
      trail && trail.length > 1
        ? { type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: trail.map((p) => [p[1], p[0]]) } }] }
        : empty;
    (map.current?.getSource("jr-trail") as maplibregl.GeoJSONSource | undefined)?.setData(trailData.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trailKey]);

  // ---- driving route ----
  const rk = route ? `${route.from.join(",")}|${route.to.join(",")}` : "";
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const apply = (coords: [number, number][]) => {
      routeData.current = coords.length
        ? { type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: coords } }] }
        : empty;
      (m.getSource("jr-route") as maplibregl.GeoJSONSource | undefined)?.setData(routeData.current);
    };
    if (!route) {
      apply([]);
      routeFitted.current = false;
      latest.current.onRoute?.(null);
      return;
    }
    const ctl = new AbortController();
    fetch(`/api/geo/route?from=${route.from.join(",")}&to=${route.to.join(",")}`, { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: { route: (RouteInfo & { geometry: [number, number][] }) | null }) => {
        if (!d.route) throw new Error("no route");
        apply(d.route.geometry);
        latest.current.onRoute?.({ distanceKm: d.route.distanceKm, durationMin: d.route.durationMin });
        if (!routeFitted.current) {
          routeFitted.current = true;
          const b = new maplibregl.LngLatBounds(d.route.geometry[0], d.route.geometry[0]);
          d.route.geometry.forEach((p) => b.extend(p));
          m.fitBounds(b, { padding: 60, maxZoom: 15, duration: 600 });
        }
      })
      .catch((e) => {
        if (e?.name === "AbortError") return;
        apply([]);
        latest.current.onRoute?.(null);
      });
    return () => ctl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rk]);

  if (failed) {
    return (
      <div style={{ height }} className="grid w-full place-items-center rounded-xl border border-slate-200 bg-slate-50 p-6 text-center shadow-sm">
        <div className="max-w-sm text-sm text-slate-600">
          <p className="font-semibold text-slate-800">Interactive map unavailable</p>
          <p className="mt-1">Your browser has WebGL turned off, so the map cannot be drawn. Everything else still works. Use the search box or your current location instead.</p>
          <a className="mt-2 inline-block font-semibold text-leaf-700 underline" target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${center[0]}&mlon=${center[1]}#map=15/${center[0]}/${center[1]}`}>
            Open this area in OpenStreetMap
          </a>
        </div>
      </div>
    );
  }

  return <div ref={box} style={{ height }} className="relative z-0 w-full overflow-hidden rounded-xl border border-slate-200 shadow-sm" role="application" aria-label="Interactive map" />;
}
