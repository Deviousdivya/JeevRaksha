"use client";
import { CheckCircle2, Circle, Copy, HandHeart, LifeBuoy, MessageCircle, Share2, UserPlus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useT } from "@/lib/i18n";
import { CONSOLE_URL } from "@/lib/mode";
import type { PublicCase } from "@/lib/views";
import { Alert, Btn, Card } from "./ui";

const REASONS: { v: "safe" | "moved" | "false_alarm"; k: "help.resolve.safe" | "help.resolve.moved" | "help.resolve.false" }[] = [
  { v: "safe", k: "help.resolve.safe" },
  { v: "moved", k: "help.resolve.moved" },
  { v: "false_alarm", k: "help.resolve.false" },
];

/**
 * Shown while nobody has taken a case. Makes the backup chain visible (NGOs, authorities, community volunteers),
 * and gives the reporter real levers: widen the volunteer search, recruit people by sharing the case, or close
 * the case if the animal is already safe.
 */
export default function HelpPanel({ c, reporterKey, onChanged }: { c: PublicCase; reporterKey: string | null; onChanged: () => void }) {
  const t = useT();
  const [msg, setMsg] = useState<{ tone: "success" | "error" | "info"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);

  const notified = c.broadcast?.notifiedCount ?? 0;
  const radius = c.broadcast?.radiusKm ?? 0;
  const ngoDone = !!c.responder || c.escalations > 0 || c.escalatedToAuthority;
  const shareUrl = typeof window !== "undefined" ? `${window.location.origin}/track/${c.id}` : "";
  const shareText = t("help.shareText", { place: c.landmark || c.species, url: shareUrl });
  const consoleJoin = `${CONSOLE_URL}/volunteer/join`;

  async function post(path: string, body: Record<string, unknown>) {
    setBusy(true);
    try {
      const r = await fetch(`/api/reports/${c.id}/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: reporterKey, ...body }) });
      const j = await r.json().catch(() => ({}));
      return { ok: r.ok, j };
    } finally {
      setBusy(false);
    }
  }

  async function widen() {
    const r = await post("escalate", {});
    if (r.ok) {
      setMsg({ tone: "success", text: t("help.moreDone", { n: r.j.notified, km: r.j.radiusKm }) });
      onChanged();
    } else setMsg({ tone: "info", text: r.j.error ?? "Could not alert more volunteers" });
  }

  async function resolve(reason: string) {
    const r = await post("resolve", { reason });
    if (r.ok) {
      setMsg({ tone: "success", text: t("help.resolved") });
      onChanged();
    } else setMsg({ tone: "error", text: r.j.error ?? "Could not close the case" });
  }

  async function nativeShare() {
    try {
      if (navigator.share) return await navigator.share({ text: shareText });
      await navigator.clipboard.writeText(shareUrl);
      setMsg({ tone: "success", text: t("help.copied") });
    } catch {
      /* user dismissed the share sheet */
    }
  }

  const Step = ({ done, children }: { done: boolean; children: React.ReactNode }) => (
    <li className="flex items-start gap-2.5 text-sm">
      {done ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-leaf-600" /> : <Circle className="mt-0.5 h-4 w-4 shrink-0 text-slate-300" />}
      <span className={done ? "text-ink-900" : "text-slate-400"}>{children}</span>
    </li>
  );

  return (
    <Card className="border-amber-200 bg-gradient-to-br from-amber-50 to-white">
      <h2 className="flex items-center gap-2 font-bold text-amber-900"><LifeBuoy className="h-4 w-4" /> {t("help.title")}</h2>
      <p className="mb-3 text-xs text-amber-800">{t("help.sub")}</p>
      <ul className="space-y-2">
        <Step done={ngoDone}>{t("help.s1")}</Step>
        <Step done={c.escalatedToAuthority}>{t("help.s2")}</Step>
        <Step done={!!c.broadcast}>{c.broadcast ? (notified > 0 ? t("help.s3", { n: notified, km: radius }) : t("help.s3none")) : t("help.s3wait")}</Step>
      </ul>

      <div className="mt-4 flex flex-wrap gap-2">
        {reporterKey && radius < 40 && c.broadcast && (
          <Btn size="sm" variant="accent" disabled={busy} onClick={widen}><HandHeart className="h-3.5 w-3.5" /> {t("help.more")}</Btn>
        )}
        <a href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-xl bg-[#25D366] px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:brightness-95"><MessageCircle className="h-3.5 w-3.5" /> {t("help.share")}</a>
        <Btn size="sm" variant="ghost" onClick={nativeShare}>{typeof navigator !== "undefined" && "share" in navigator ? <Share2 className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {typeof navigator !== "undefined" && "share" in navigator ? "Share" : t("help.copy")}</Btn>
      </div>

      {msg && <div className="mt-3"><Alert tone={msg.tone}>{msg.text}</Alert></div>}

      <Link href={consoleJoin} className="mt-4 flex items-center gap-2 rounded-xl border border-leaf-200 bg-white p-2.5 text-xs font-semibold text-leaf-800 hover:bg-leaf-50"><UserPlus className="h-4 w-4 shrink-0" /> {t("help.cta")}</Link>

      {reporterKey && (
        <div className="mt-4 border-t border-amber-200/70 pt-3">
          <button className="text-xs font-semibold text-slate-600 underline" onClick={() => setOpen(!open)}>{t("help.resolve")}</button>
          {open && (
            <div className="mt-2 flex flex-wrap gap-2">
              {REASONS.map((r) => <Btn key={r.v} size="sm" variant="ghost" disabled={busy} onClick={() => resolve(r.v)}>{t(r.k)}</Btn>)}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
