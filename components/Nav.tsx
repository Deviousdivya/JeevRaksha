"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { markRead } from "@/lib/engine";
import { timeAgo } from "./ui";
import { useStore } from "./Store";

const LINKS = [
  { href: "/report", label: "Report" },
  { href: "/ngo", label: "NGO" },
  { href: "/vet", label: "Vet" },
  { href: "/admin", label: "Admin" },
];

export default function Nav() {
  const path = usePathname();
  const { session, logout, state, update, now } = useStore();
  const [open, setOpen] = useState(false);

  const inbox = session
    ? state.notifications.filter((n) => (session.role === "admin" ? n.to === "admin" : session.orgId ? n.to === `org:${session.orgId}` : false))
    : [];
  const target = session ? (session.role === "admin" ? "admin" : `org:${session.orgId}`) : "";
  const unread = inbox.filter((n) => !n.read).length;

  return (
    <header className="sticky top-0 z-[1000] border-b border-slate-200 bg-white/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3">
        <Link href="/" className="flex items-center gap-2 text-lg font-extrabold text-leaf-700">
          <span aria-hidden>🐾</span> JeevRaksha
        </Link>
        <nav className="flex flex-1 gap-1 overflow-x-auto" aria-label="Main">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className={`rounded-md px-3 py-1.5 text-sm font-medium ${path.startsWith(l.href) ? "bg-leaf-100 text-leaf-700" : "text-slate-600 hover:bg-slate-100"}`}
            >
              {l.label}
            </Link>
          ))}
        </nav>
        {session && inbox.length >= 0 && session.role !== "citizen" && (
          <div className="relative">
            <button
              aria-label={`Notifications, ${unread} unread`}
              onClick={() => {
                setOpen(!open);
                if (!open) update((s) => markRead(s, target));
              }}
              className="relative rounded-md p-2 hover:bg-slate-100"
            >
              🔔
              {unread > 0 && (
                <span className="absolute -right-0.5 -top-0.5 rounded-full bg-red-600 px-1.5 text-[10px] font-bold text-white">{unread}</span>
              )}
            </button>
            {open && (
              <div className="absolute right-0 mt-2 max-h-96 w-80 overflow-auto rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
                {inbox.length === 0 && <p className="p-3 text-sm text-slate-500">No notifications</p>}
                {inbox.slice(0, 20).map((n) => (
                  <Link
                    key={n.id}
                    href={n.caseId ? `/track/${n.caseId}` : "#"}
                    onClick={() => setOpen(false)}
                    className="block rounded-lg p-2 text-sm hover:bg-slate-50"
                  >
                    <div className="text-slate-800">{n.text}</div>
                    <div className="text-xs text-slate-400">{timeAgo(n.at, now)}</div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}
        {session ? (
          <button onClick={logout} className="whitespace-nowrap rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50">
            {session.name} · Sign out
          </button>
        ) : (
          <Link href="/login" className="whitespace-nowrap rounded-md bg-leaf-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-leaf-700">
            Sign in
          </Link>
        )}
      </div>
    </header>
  );
}
