"use client";
import { useEffect, useRef, useState } from "react";
import { haversineKm } from "@/lib/geo";

export interface LiveShare {
  status: "idle" | "sharing" | "denied" | "unsupported" | "error";
  pos: { lat: number; lng: number; acc: number } | null;
  /** when a position was last accepted by the server */
  lastSent: number;
  /** last server-side verdict: the rescuer is within range of an animal */
  arrived: boolean;
}

const MIN_INTERVAL_MS = 5_000;
const HEARTBEAT_MS = 20_000;
const MIN_MOVE_M = 10;

/**
 * Shares this device's GPS with the server for every case that has an active trip. One watcher serves all of
 * them. Posts at most every 5 s, only when the device moved >= 10 m (or every 20 s as a heartbeat), so it stays
 * light on battery and data. Works while the page is open; browsers pause background tabs, so keep it visible.
 */
export function useLiveShare(caseIds: string[]): LiveShare {
  const [state, setState] = useState<LiveShare>({ status: "idle", pos: null, lastSent: 0, arrived: false });
  const ids = useRef(caseIds);
  ids.current = caseIds;
  const key = [...caseIds].sort().join(",");

  useEffect(() => {
    if (!key) {
      setState((s) => ({ ...s, status: "idle", arrived: false }));
      return;
    }
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setState((s) => ({ ...s, status: "unsupported" }));
      return;
    }
    let lastPost = 0;
    let lastPt: { lat: number; lng: number } | null = null;
    let wake: WakeLockSentinel | null = null;
    navigator.wakeLock?.request("screen").then((w) => (wake = w)).catch(() => {});

    const watch = navigator.geolocation.watchPosition(
      (p) => {
        const here = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy };
        setState((s) => ({ ...s, status: "sharing", pos: here }));
        const now = Date.now();
        const movedM = lastPt ? haversineKm(lastPt.lat, lastPt.lng, here.lat, here.lng) * 1000 : Infinity;
        if (now - lastPost < MIN_INTERVAL_MS || (movedM < MIN_MOVE_M && now - lastPost < HEARTBEAT_MS)) return;
        lastPost = now;
        lastPt = here;
        for (const caseId of ids.current) {
          fetch("/api/console/location", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ caseId, lat: here.lat, lng: here.lng, acc: here.acc, speed: p.coords.speed ?? undefined, heading: p.coords.heading ?? undefined }),
          })
            .then(async (r) => {
              if (!r.ok) return;
              const j = (await r.json().catch(() => ({}))) as { arrived?: boolean };
              setState((s) => ({ ...s, lastSent: Date.now(), arrived: s.arrived || !!j.arrived }));
            })
            .catch(() => {});
        }
      },
      (err) => setState((s) => ({ ...s, status: err.code === err.PERMISSION_DENIED ? "denied" : "error" })),
      { enableHighAccuracy: true, maximumAge: 5_000, timeout: 20_000 },
    );
    return () => {
      navigator.geolocation.clearWatch(watch);
      wake?.release().catch(() => {});
    };
  }, [key]);

  return state;
}
