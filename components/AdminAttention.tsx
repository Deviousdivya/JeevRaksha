"use client";
import { BadgeCheck, HandHeart, HeartHandshake, Siren, X } from "lucide-react";
import { useState } from "react";
import type { AppState } from "@/lib/types";
import { Badge, Btn, Card, CaseLink, Empty, PriorityBadge, SectionTitle, timeAgo } from "./ui";

type Run = (body: Record<string, unknown>) => Promise<void>;

/**
 * Cases nobody has taken yet, oldest first, with the levers an administrator has: alert more community
 * volunteers (wider radius) or close a duplicate/false report. Plus the volunteer roster and trust levels.
 */
export default function AdminAttention({ state, now, run }: { state: AppState; now: number; run: Run }) {
  const [closing, setClosing] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const waiting = state.cases.filter((c) => !c.accepted && c.status !== "closed" && !c.volunteer).sort((a, b) => a.createdAt - b.createdAt);
  const volunteers = state.orgs.filter((o) => o.kind === "volunteer");
  const helping = state.cases.filter((c) => c.volunteer && c.status !== "closed");

  return (
    <>
      <section>
        <SectionTitle count={waiting.length} right={helping.length > 0 && <Badge tone="blue">{helping.length} with volunteers</Badge>}>
          <Siren className="h-5 w-5 text-red-600" /> Unattended cases
        </SectionTitle>
        {waiting.length === 0 ? (
          <Empty icon={HeartHandshake}>Every open case has someone on it.</Empty>
        ) : (
          <div className="space-y-3">
            {waiting.map((c) => (
              <Card key={c.id} className="!border-l-4 !border-l-red-400">
                <div className="flex flex-wrap items-center gap-2">
                  <CaseLink id={c.id} /> <PriorityBadge p={c.priority} />
                  <span className="text-sm text-ink-500">{c.species} · {c.type} · waiting {timeAgo(c.createdAt, now).replace(" ago", "")}</span>
                  {c.escalatedToAuthority && <Badge tone="red">with authorities</Badge>}
                  {c.broadcast ? <Badge tone={c.broadcast.notified.length ? "blue" : "amber"}>volunteers: {c.broadcast.notified.length} alerted within {c.broadcast.radiusKm} km</Badge> : <Badge tone="slate">volunteers not alerted yet</Badge>}
                </div>
                <p className="mt-1.5 text-sm">{c.description}</p>
                {closing === c.id ? (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Reason shown to the reporter (duplicate, false report, resolved…)" maxLength={300} aria-label="Reason for closing" className="!w-auto min-w-[260px] flex-1" />
                    <Btn size="sm" variant="danger" disabled={note.trim().length < 3} onClick={() => run({ action: "closeCase", caseId: c.id, note }).then(() => { setClosing(null); setNote(""); })}>Close case</Btn>
                    <Btn size="sm" variant="ghost" onClick={() => setClosing(null)}>Cancel</Btn>
                  </div>
                ) : (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Btn size="sm" onClick={() => run({ action: "broadcast", caseId: c.id, radiusKm: 25 })}><HandHeart className="h-3.5 w-3.5" /> Alert volunteers (25 km)</Btn>
                    <Btn size="sm" variant="ghost" onClick={() => run({ action: "broadcast", caseId: c.id, radiusKm: 40 })}>Widen to 40 km</Btn>
                    <Btn size="sm" variant="ghost" onClick={() => setClosing(c.id)}><X className="h-3.5 w-3.5" /> Close</Btn>
                  </div>
                )}
              </Card>
            ))}
          </div>
        )}
      </section>

      <section>
        <SectionTitle count={volunteers.length}><HeartHandshake className="h-5 w-5 text-leaf-700" /> Community volunteers</SectionTitle>
        <Card className="max-h-80 space-y-1 overflow-auto !p-3">
          {volunteers.length === 0 && <p className="p-3 text-sm text-ink-500">No volunteers yet. Share the volunteer sign-up page so people near animals in need can join.</p>}
          {volunteers.map((o) => (
            <div key={o.id} className="flex items-center justify-between gap-2 rounded-xl p-2 text-sm hover:bg-slate-50">
              <div className="min-w-0">
                <div className="flex items-center gap-2 font-semibold"><span className="truncate">{o.name}</span>{o.verified && <BadgeCheck className="h-4 w-4 text-leaf-600" />}{!o.available && <Badge tone="slate">paused</Badge>}</div>
                <div className="text-xs text-ink-500">{o.radiusKm ?? 15} km range · {o.species.join(", ")}{o.hasVehicle ? " · has vehicle" : ""} · {o.address || "no address"}</div>
              </div>
              {o.verified ? <Btn size="sm" variant="ghost" onClick={() => run({ action: "revoke", orgId: o.id })}>Remove verification</Btn> : <Btn size="sm" variant="soft" title="Verified volunteers are also offered large animals, wildlife and snakes" onClick={() => run({ action: "approve", orgId: o.id })}>Verify</Btn>}
            </div>
          ))}
        </Card>
      </section>
    </>
  );
}
