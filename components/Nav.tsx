"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { APP_MODE, CONSOLE_URL, REPORT_URL } from "@/lib/mode";
import { timeAgo } from "./ui";
import { useStore } from "./Store";

function Bell() {
  const { state, act, now } = useStore();
  const [open, setOpen] = useState(false);
  const unread = state.notifications.filter((n) => !n.read).length;
  return (
    <div className="relative">
      <button
        aria-label={`Notifications, ${unread} unread`}
        onClick={() => {
          setOpen(!open);
          if (!open && unread) void act({ action: "markRead" });
        }}
        className="relative rounded-md p-2 hover:bg-slate-100"
      >
        🔔
        {unread > 0 && <span className="absolute -right-0.5 -top-0.5 rounded-full bg-red-600 px-1.5 text-[10px] font-bold text-white">{unread}</span>}
      </button>
      {open && (
        <div className="absolute right-0 mt-2 max-h-96 w-80 overflow-auto rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
          {state.notifications.length === 0 && <p className="p-3 text-sm text-slate-500">No notifications</p>}
          {state.notifications.slice(0, 20).map((n) => (
            <Link key={n.id} href={n.caseId ? `/track/${n.caseId}` : "#"} onClick={() => setOpen(false)} className="block rounded-lg p-2 text-sm hover:bg-slate-50">
              <div className="text-slate-800">{n.text}</div>
              <div className="text-xs text-slate-400">{timeAgo(n.at, now)}</div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export default function Nav() {
  const path = usePathname();
  const router = useRouter();
  const { session, logout } = useStore();
  const report = APP_MODE !== "console";
  const staff = APP_MODE !== "report";

  const links: { href: string; label: string }[] = [];
  if (report) links.push({ href: "/report", label: "Report an animal" }, { href: "/track", label: "Track a case" });
  if (staff && session) {
    if (session.role === "ngo") links.push({ href: "/ngo", label: "NGO dashboard" });
    if (session.role === "vet") links.push({ href: "/vet", label: "Vet dashboard" });
    if (session.role === "admin") links.push({ href: "/admin", label: "Admin" });
  }

  return (
    <header className="sticky top-0 z-[1000] border-b border-slate-200 bg-white/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3">
        <Link href="/" className="flex items-center gap-2 whitespace-nowrap text-lg font-extrabold text-leaf-700">
          <span aria-hidden>🐾</span> JeevRaksha
          {APP_MODE === "console" && <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">Console</span>}
        </Link>
        <nav className="flex flex-1 gap-1 overflow-x-auto" aria-label="Main">
          {links.map((l) => (
            <Link key={l.href} href={l.href} className={`whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium ${path.startsWith(l.href) ? "bg-leaf-100 text-leaf-700" : "text-slate-600 hover:bg-slate-100"}`}>
              {l.label}
            </Link>
          ))}
        </nav>
        {staff && session && <Bell />}
        {staff && session && (
          <button
            onClick={async () => {
              await logout();
              router.push("/login");
            }}
            className="whitespace-nowrap rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50"
          >
            {session.name} · Sign out
          </button>
        )}
        {staff && !session && APP_MODE === "all" && (
          <Link href="/login" className="whitespace-nowrap rounded-md bg-leaf-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-leaf-700">
            Staff sign in
          </Link>
        )}
        {APP_MODE === "report" && CONSOLE_URL && (
          <a href={CONSOLE_URL} className="whitespace-nowrap rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium hover:bg-slate-50">
            NGO / Vet login →
          </a>
        )}
        {APP_MODE === "console" && REPORT_URL && (
          <a href={REPORT_URL} className="whitespace-nowrap rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium hover:bg-slate-50">
            Public report site →
          </a>
        )}
      </div>
    </header>
  );
}
