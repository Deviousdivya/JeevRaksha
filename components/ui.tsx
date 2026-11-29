"use client";
import { AlertTriangle, CheckCircle2, Info, Loader2, XCircle, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useT, type Key } from "@/lib/i18n";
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

export const ORG_ICON: Record<string, string> = { ngo: "paw", vet: "vet", shelter: "home", authority: "gov" };

export function PriorityBadge({ p }: { p: Priority }) {
  const t = useT();
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide ${PRIORITY_STYLE[p]}`}>{t(`prio.${p}` as Key)}</span>;
}

export function StatusPill({ status }: { status: CaseStatus }) {
  const t = useT();
  const label = t(`stage.${status}` as Key);
  return <span className="inline-flex items-center rounded-full bg-leaf-100 px-2.5 py-0.5 text-xs font-semibold text-leaf-700">{label}</span>;
}

export function Badge({ children, tone = "slate" }: { children: React.ReactNode; tone?: "slate" | "green" | "amber" | "red" | "blue" }) {
  const t = {
    slate: "bg-slate-100 text-slate-700",
    green: "bg-leaf-100 text-leaf-700",
    amber: "bg-amber-100 text-amber-800",
    red: "bg-red-100 text-red-700",
    blue: "bg-blue-100 text-blue-800",
  }[tone];
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${t}`}>{children}</span>;
}

export function Stepper({ status }: { status: CaseStatus }) {
  const t = useT();
  const idx = STAGES.findIndex((s) => s.key === status);
  return (
    <ol className="flex flex-wrap items-center gap-1.5" aria-label="Case progress">
      {STAGES.map((s, i) => (
        <li
          key={s.key}
          aria-current={i === idx ? "step" : undefined}
          className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${
            i < idx ? "bg-leaf-100 text-leaf-700" : i === idx ? "bg-leaf-600 text-white shadow-sm" : "bg-slate-100 text-slate-400"
          }`}
        >
          {i < idx && <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />}
          {t(`stage.${s.key}` as Key)}
        </li>
      ))}
    </ol>
  );
}

export function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`rounded-2xl border border-slate-200/80 bg-white p-5 shadow-card ${className}`}>{children}</div>;
}

export function Btn({
  children,
  onClick,
  variant = "primary",
  size = "md",
  disabled,
  type = "button",
  title,
  className = "",
}: {
  children: React.ReactNode;
  onClick?: () => void;
  variant?: "primary" | "ghost" | "danger" | "accent" | "soft";
  size?: "sm" | "md" | "lg";
  disabled?: boolean;
  type?: "button" | "submit";
  title?: string;
  className?: string;
}) {
  const v = {
    primary: "bg-leaf-600 text-white shadow-sm hover:bg-leaf-700",
    accent: "bg-paw-500 text-white shadow-sm hover:bg-paw-600",
    danger: "bg-red-600 text-white shadow-sm hover:bg-red-700",
    soft: "bg-leaf-50 text-leaf-700 hover:bg-leaf-100",
    ghost: "border border-slate-300 bg-white text-ink-700 shadow-sm hover:bg-slate-50",
  }[variant];
  const sz = { sm: "px-3 py-1.5 text-xs", md: "px-4 py-2.5 text-sm", lg: "px-6 py-3 text-base" }[size];
  return (
    <button
      type={type}
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition focus-visible:ring-4 disabled:cursor-not-allowed disabled:opacity-45 ${sz} ${v} ${className}`}
    >
      {children}
    </button>
  );
}

export function PageHeader({ title, subtitle, actions, icon: Icon }: { title: string; subtitle?: React.ReactNode; actions?: React.ReactNode; icon?: LucideIcon }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div className="flex items-start gap-3">
        {Icon && (
          <span className="mt-0.5 grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-leaf-100 text-leaf-700">
            <Icon className="h-5 w-5" aria-hidden />
          </span>
        )}
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-ink-500">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function SectionTitle({ children, count, right }: { children: React.ReactNode; count?: number; right?: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-2">
      <h2 className="flex items-center gap-2 text-lg font-bold">
        {children}
        {count !== undefined && <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-semibold text-slate-700">{count}</span>}
      </h2>
      {right}
    </div>
  );
}

export function Stat({ icon: Icon, value, label, tone = "green" }: { icon: LucideIcon; value: React.ReactNode; label: string; tone?: "green" | "red" | "amber" | "blue" | "slate" }) {
  const t = { green: "bg-leaf-100 text-leaf-700", red: "bg-red-100 text-red-700", amber: "bg-amber-100 text-amber-700", blue: "bg-blue-100 text-blue-700", slate: "bg-slate-100 text-slate-600" }[tone];
  return (
    <Card className="flex items-center gap-4 !p-4">
      <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${t}`}>
        <Icon className="h-5 w-5" aria-hidden />
      </span>
      <div>
        <div className="text-2xl font-extrabold leading-none">{value}</div>
        <div className="mt-1 text-xs font-medium text-ink-500">{label}</div>
      </div>
    </Card>
  );
}

export function Alert({ children, tone = "info" }: { children: React.ReactNode; tone?: "info" | "warn" | "error" | "success" }) {
  const cfg = {
    info: ["border-blue-200 bg-blue-50 text-blue-900", Info],
    warn: ["border-amber-300 bg-amber-50 text-amber-900", AlertTriangle],
    error: ["border-red-200 bg-red-50 text-red-800", XCircle],
    success: ["border-leaf-200 bg-leaf-50 text-leaf-800", CheckCircle2],
  }[tone] as [string, LucideIcon];
  const Icon = cfg[1];
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`flex items-start gap-3 rounded-xl border p-3.5 text-sm ${cfg[0]}`}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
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
    <span className={`rounded-md px-2 py-0.5 font-mono text-xs font-semibold ${overdue ? "bg-red-100 text-red-700" : "bg-slate-100 text-slate-700"}`}>
      {overdue ? `overdue ${mm}:${ss}` : `respond in ${mm}:${ss}`}
    </span>
  );
}

export function CaseLink({ id }: { id: string }) {
  return (
    <Link href={`/track/${id}`} className="font-mono text-sm font-bold text-leaf-700 underline-offset-2 hover:underline">
      {id}
    </Link>
  );
}

export function Empty({ children, icon: Icon }: { children: React.ReactNode; icon?: LucideIcon }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-slate-300 bg-white/60 p-8 text-center text-sm text-ink-500">
      {Icon && <Icon className="h-7 w-7 text-slate-400" aria-hidden />}
      <p>{children}</p>
    </div>
  );
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 p-10 text-sm text-ink-500" role="status">
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {label}
    </div>
  );
}

export function formatEta(minutes: number): string {
  const m = Math.max(1, Math.round(minutes));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}
