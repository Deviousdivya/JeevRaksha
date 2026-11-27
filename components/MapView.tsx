"use client";
import { useEffect, useRef } from "react";
import type { Map as LMap, LayerGroup } from "leaflet";

export interface MapMarker {
  lat: number;
  lng: number;
  color: string;
  label?: string;
  radius?: number;
  square?: boolean;
  href?: string;
}

interface Props {
  center: [number, number];
  zoom?: number;
  markers?: MapMarker[];
  height?: number;
  /** enables click-to-pick; shows a draggable pin */
  pick?: { lat: number; lng: number } | null;
  onPick?: (lat: number, lng: number) => void;
  /** heat circles for hotspots */
  heat?: { lat: number; lng: number; weight: number }[];
}

export default function MapView({ center, zoom = 12, markers = [], height = 320, pick, onPick, heat = [] }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<LMap | null>(null);
  const layer = useRef<LayerGroup | null>(null);
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;
  const LRef = useRef<typeof import("leaflet") | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !el.current || map.current) return;
      LRef.current = L;
      const m = L.map(el.current, { scrollWheelZoom: false }).setView(center, zoom);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap contributors",
        maxZoom: 19,
      }).addTo(m);
      layer.current = L.layerGroup().addTo(m);
      m.on("click", (e) => onPickRef.current?.(e.latlng.lat, e.latlng.lng));
      map.current = m;
      draw();
    })();
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function draw() {
    const L = LRef.current;
    if (!L || !layer.current) return;
    layer.current.clearLayers();
    for (const h of heat) {
      L.circle([h.lat, h.lng], { radius: 500 + h.weight * 300, color: "#dc2626", weight: 0, fillColor: "#dc2626", fillOpacity: 0.12 }).addTo(layer.current);
    }
    for (const mk of markers) {
      const m = mk.square
        ? L.rectangle([[mk.lat - 0.0025, mk.lng - 0.0025], [mk.lat + 0.0025, mk.lng + 0.0025]], { color: "#fff", weight: 2, fillColor: mk.color, fillOpacity: 0.95 })
        : L.circleMarker([mk.lat, mk.lng], { radius: mk.radius ?? 9, color: "#fff", weight: 2, fillColor: mk.color, fillOpacity: 0.95 });
      if (mk.label) m.bindTooltip(mk.label);
      if (mk.href) m.on("click", () => (window.location.href = mk.href!));
      m.addTo(layer.current);
    }
    if (pick) {
      L.circleMarker([pick.lat, pick.lng], { radius: 11, color: "#1d6a47", weight: 3, fillColor: "#fff", fillOpacity: 1 }).addTo(layer.current);
    }
  }

  useEffect(draw, [markers, heat, pick]);
  useEffect(() => {
    map.current?.setView(center, map.current.getZoom());
  }, [center[0], center[1]]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={el} style={{ height }} className="z-0 w-full overflow-hidden rounded-xl border border-slate-200" role="application" aria-label="Map" />;
}
