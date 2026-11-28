"use client";
import Link from "next/link";
import type { Case, CaseStatus, Priority } from "@/lib/types";

export const PRIORITY_STYLE: Record<Priority, string> = {
  critical: "bg-red-600 text-white",
  high: "bg-orange-500 text-white",
  medium: "bg-amber-400 text-amber-950",
  low: "bg-emerald-500 text-white",
};
export const PRIORITY_HEX: Record<Priority, string> = {
  critical: "#dc2626",
  high: "#f97316",
  medium: "#f5b301",
  low: "#10b981",
};

export const STAGES: { key: CaseStatus; label: string }[] = [
  { key: "reported", label: "Reported" },
  { key: "assigned", label: "Assigned" },
  { key: "rescue", label: "Rescue" },
  { key: "treatment", label: "Vet treatment" },
  { key: "recovery", label: "Recovery" },
  { key: "shelter", label: "Shelter / Release" },
  { key: "closed", label: "Closed" },
];

export function PriorityBadge({ p }: { p: Priority }) {
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide ${PRIORITY_STYLE[p]}`}>{p}</span>;
}

export function StatusPill({ status }: { status: CaseStatus }) {
  const label = STAGES.find((s) => s.key === status)?.label ?? status;
  return <span className="rounded-full bg-leaf-100 px-2.5 py-0.5 text-xs font-semibold text-leaf-700">{label}</span>;
}

export function Stepper({ status }: { status: CaseStatus }) {
  const idx = STAGES.findIndex((s) => s.key === status);
  return (
    <ol className="flex flex-wrap gap-1.5" aria-label="Case progress">
      {STAGES.map((s, i) => (
        <li
          key={s.key}
          className={`rounded-md px-2 py-1 text-xs font-medium ${
            i < idx ? "bg-leaf-100 text-leaf-700" : i === idx ? "bg-leaf-600 text-white" : "bg-slate-100 text-slate-400"
          }`}
        >
          {i < idx ? "✓ " : ""}
          {s.label}
        </li>
      ))}
    </ol>
  );
}

export function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`rounded-xl border border-slate-200 bg-white p-4 shadow-sm ${className}`}>{children}</div>;
}

export function Btn({
  children,
  onClick,
  variant = "primary",
  disabled,
  type = "button",
  title,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  variant?: "primary" | "ghost" | "danger" | "accent";
  disabled?: boolean;
  type?: "button" | "submit";
  title?: string;
}) {
  const v = {
    primary: "bg-leaf-600 text-white hover:bg-leaf-700",
    accent: "bg-paw-500 text-white hover:bg-paw-600",
    danger: "bg-red-600 text-white hover:bg-red-700",
    ghost: "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50",
  }[variant];
  return (
    <button
      type={type}
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={`rounded-lg px-3.5 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${v}`}
    >
      {children}
    </button>
  );
}

export function timeAgo(ts: number, now: number): string {
  const m = Math.max(0, Math.round((now - ts) / 60000));
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 6) / 10;
  if (h < 24) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}

export function SlaTimer({
  c,
  now,
  sla,
}: {
  c: Pick<Case, "accepted" | "status" | "escalatedToAuthority" | "offeredAt">;
  now: number;
  sla: number;
}) {
  if (c.accepted || c.status !== "reported" || c.escalatedToAuthority) return null;
  const left = Math.round((c.offeredAt + sla * 60000 - now) / 1000);
  const overdue = left <= 0;
  const mm = Math.floor(Math.abs(left) / 60);
  const ss = String(Math.abs(left) % 60).padStart(2, "0");
  return (
    <span className={`rounded-md px-2 py-0.5 text-xs font-mono font-semibold ${overdue ? "bg-red-100 text-red-700" : "bg-slate-100 text-slate-700"}`}>
      {overdue ? `overdue ${mm}:${ss}` : `respond in ${mm}:${ss}`}
    </span>
  );
}

export function CaseLink({ id }: { id: string }) {
  return (
    <Link href={`/track/${id}`} className="font-mono text-sm font-semibold text-leaf-700 underline-offset-2 hover:underline">
      {id}
    </Link>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">{children}</p>;
}

export function Loading() {
  return <p className="p-8 text-center text-slate-500">Loading…</p>;
}

export const ORG_ICON: Record<string, string> = { ngo: "🐾", vet: "⚕️", shelter: "🏠", authority: "🏛️" };

export function formatEta(minutes: number): string {
  const m = Math.max(1, Math.round(minutes));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}
