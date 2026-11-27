"use client";
import { useCallback, useEffect, useState } from "react";

/** Fetch a JSON endpoint now and then every `ms` while the tab is visible. Keeps the last good data on errors. */
export function usePoll<T>(url: string | null, ms = 4000) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<{ status: number; message: string } | null>(null);
  const [loading, setLoading] = useState(!!url);

  const load = useCallback(async () => {
    if (!url) return;
    try {
      const r = await fetch(url, { cache: "no-store" });
      if (r.ok) {
        setData(await r.json());
        setError(null);
      } else {
        const j = await r.json().catch(() => ({}));
        setError({ status: r.status, message: j.error ?? "Request failed" });
      }
    } catch {
      setError((e) => e ?? { status: 0, message: "Network error" });
    } finally {
      setLoading(false);
    }
  }, [url]);

  useEffect(() => {
    if (!url) return;
    setLoading(true);
    load();
    const t = setInterval(() => !document.hidden && load(), ms);
    const onVis = () => !document.hidden && load();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [url, ms, load]);

  return { data, error, loading, reload: load };
}
