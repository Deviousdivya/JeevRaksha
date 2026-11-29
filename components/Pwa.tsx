"use client";
import { CheckCircle2, CloudUpload, WifiOff, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { APP_MODE } from "@/lib/mode";
import { flushQueue, getQueue, QUEUE_EVENT } from "@/lib/localCases";
import { useT } from "@/lib/i18n";

/** Registers the service worker (public site only) and sends any reports that were saved while offline. */
export default function Pwa() {
  const t = useT();
  const [online, setOnline] = useState(true);
  const [queued, setQueued] = useState(0);
  const [sent, setSent] = useState<{ id: string }[]>([]);

  const refresh = useCallback(() => setQueued(getQueue().length), []);
  const flush = useCallback(async () => {
    const done = await flushQueue();
    if (done.length) setSent((s) => [...s, ...done]);
    refresh();
  }, [refresh]);

  useEffect(() => {
    if (APP_MODE === "console") return;
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
    }
    setOnline(navigator.onLine);
    refresh();
    void flush();
    const up = () => {
      setOnline(true);
      void flush();
    };
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    window.addEventListener(QUEUE_EVENT, refresh);
    const retry = setInterval(() => navigator.onLine && getQueue().length && void flush(), 20_000);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
      window.removeEventListener(QUEUE_EVENT, refresh);
      clearInterval(retry);
    };
  }, [flush, refresh]);

  if (APP_MODE === "console") return null;
  if (online && queued === 0 && sent.length === 0) return null;

  return (
    <div className="fixed inset-x-0 bottom-0 z-[1500] flex flex-col items-center gap-2 p-3" role="status" aria-live="polite">
      {!online && (
        <div className="flex max-w-xl items-center gap-3 rounded-2xl bg-ink-900 px-4 py-3 text-sm font-medium text-white shadow-lift">
          <WifiOff className="h-5 w-5 shrink-0" />
          <span>{queued > 0 ? t("offline.queued", { n: queued }) : t("offline.banner")}</span>
        </div>
      )}
      {online && queued > 0 && (
        <div className="flex max-w-xl items-center gap-3 rounded-2xl bg-blue-700 px-4 py-3 text-sm font-medium text-white shadow-lift">
          <CloudUpload className="h-5 w-5 shrink-0 animate-pulse" /> {t("offline.sending", { n: queued })}
        </div>
      )}
      {sent.map((s) => (
        <div key={s.id} className="flex max-w-xl items-center gap-3 rounded-2xl bg-leaf-700 px-4 py-3 text-sm font-medium text-white shadow-lift">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <span>{t("offline.sent")} <b className="font-mono">{s.id}</b></span>
          <Link href={`/track/${s.id}`} className="rounded-lg bg-white/20 px-2.5 py-1 font-semibold hover:bg-white/30">{t("offline.track")}</Link>
          <button aria-label="Dismiss" onClick={() => setSent((x) => x.filter((y) => y.id !== s.id))} className="rounded-lg p-1 hover:bg-white/20"><X className="h-4 w-4" /></button>
        </div>
      ))}
    </div>
  );
}
