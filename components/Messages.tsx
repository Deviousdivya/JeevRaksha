"use client";
import { MessageCircle, Send } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n";
import type { CaseMessage } from "@/lib/types";
import { Alert, Card, timeAgo } from "./ui";

/**
 * Masked conversation between a reporter and the responders. Neither side sees the other's phone number.
 * The parent owns fetching and sending, so the same UI serves the public tracker and the staff console.
 */
export default function Messages({
  messages,
  viewer,
  onSend,
  closed,
  now,
}: {
  messages: CaseMessage[];
  viewer: "reporter" | "responder";
  onSend: (text: string) => Promise<string | null>;
  closed?: boolean;
  now: number;
}) {
  const t = useT();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [messages.length]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    setErr("");
    const problem = await onSend(text);
    setBusy(false);
    if (problem) setErr(problem);
    else setText("");
  }

  const mine = (m: CaseMessage) => (viewer === "reporter" ? m.from === "reporter" : m.from === "responder");

  return (
    <Card>
      <h2 className="flex items-center gap-2 font-bold"><MessageCircle className="h-4 w-4 text-leaf-700" /> {viewer === "reporter" ? t("msg.title") : "Reporter conversation"}</h2>
      <p className="mb-3 text-xs text-ink-500">{t("msg.sub")}</p>
      <div className="max-h-64 space-y-2 overflow-auto rounded-xl bg-slate-50 p-3" aria-live="polite">
        {messages.length === 0 && <p className="py-4 text-center text-xs text-ink-500">{t("msg.empty")}</p>}
        {messages.map((m) => (
          <div key={m.id} className={`flex ${mine(m) ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm ${mine(m) ? "rounded-br-sm bg-leaf-600 text-white" : "rounded-bl-sm border border-slate-200 bg-white"}`}>
              <div className={`mb-0.5 text-[10px] font-semibold ${mine(m) ? "text-leaf-100" : "text-slate-500"}`}>
                {mine(m) ? t("msg.you") : m.from === "reporter" ? "Reporter" : m.by || t("msg.team")} · {timeAgo(m.at, now)}
              </div>
              <div className="whitespace-pre-wrap break-words">{m.text}</div>
            </div>
          </div>
        ))}
        <div ref={end} />
      </div>
      {err && <div className="mt-2"><Alert tone="error">{err}</Alert></div>}
      {!closed && (
        <form onSubmit={send} className="mt-3 flex gap-2">
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder={t("msg.ph")} maxLength={500} aria-label={t("msg.ph")} />
          <button type="submit" disabled={busy || !text.trim()} className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-leaf-600 px-4 text-sm font-semibold text-white hover:bg-leaf-700 disabled:opacity-45">
            <Send className="h-4 w-4" /> {t("msg.send")}
          </button>
        </form>
      )}
    </Card>
  );
}
