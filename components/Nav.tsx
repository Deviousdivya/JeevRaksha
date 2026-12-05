"use client";
import { Bell, ChevronDown, LogOut, Menu, Settings, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useLocale, useT } from "@/lib/i18n";
import { APP_MODE, CONSOLE_URL, REPORT_URL } from "@/lib/mode";
import Logo from "./Logo";
import { useStore } from "./Store";
import { timeAgo } from "./ui";

function useOutsideClose(ref: React.RefObject<HTMLElement | null>, close: () => void) {
  useEffect(() => {
    const h = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && close();
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [ref, close]);
}

function NotificationBell() {
  const { state, act, now } = useStore();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const unread = state.notifications.filter((n) => !n.read).length;
  useOutsideClose(ref, () => setOpen(false));
  const [perm, setPerm] = useState<NotificationPermission | "unsupported">("unsupported");
  const seen = useRef<Set<string> | null>(null);

  useEffect(() => {
    if (typeof Notification !== "undefined") setPerm(Notification.permission);
  }, []);

  // Pop-up alerts for brand-new notifications (only after the first load, so old ones do not flood the screen).
  useEffect(() => {
    if (!state.notifications.length && seen.current === null) return;
    if (seen.current === null) {
      seen.current = new Set(state.notifications.map((x) => x.id));
      return;
    }
    for (const x of state.notifications) {
      if (seen.current.has(x.id)) continue;
      seen.current.add(x.id);
      if (!x.read && typeof Notification !== "undefined" && Notification.permission === "granted") {
        try {
          new Notification("JeevRaksha", { body: x.text, tag: x.id });
        } catch {
          /* some browsers only allow notifications from a service worker */
        }
      }
    }
  }, [state.notifications]);

  // Unread count in the tab title so it is noticeable from another tab.
  useEffect(() => {
    const original = document.title.replace(/^\(\d+\) /, "");
    document.title = unread ? `(${unread}) ${original}` : original;
    return () => {
      document.title = original;
    };
  }, [unread]);
  return (
    <div className="relative" ref={ref}>
      <button
        aria-label={`Notifications, ${unread} unread`}
        onClick={() => {
          setOpen(!open);
          if (!open && unread) void act({ action: "markRead" });
        }}
        className="relative grid h-10 w-10 place-items-center rounded-xl text-ink-700 hover:bg-slate-100"
      >
        <Bell className="h-5 w-5" />
        {unread > 0 && (
          <span className="absolute right-1 top-1 grid min-w-[18px] place-items-center rounded-full bg-red-600 px-1 text-[10px] font-bold leading-[18px] text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 z-50 mt-2 max-h-96 w-80 overflow-auto rounded-2xl border border-slate-200 bg-white p-2 shadow-lift">
          <div className="px-2 py-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">Notifications</div>
          {perm === "default" && (
            <button onClick={() => void Notification.requestPermission().then(setPerm)} className="mb-1 w-full rounded-xl bg-leaf-50 px-3 py-2 text-left text-xs font-semibold text-leaf-800 hover:bg-leaf-100">
              Turn on pop-up alerts for new cases
            </button>
          )}
          {state.notifications.length === 0 && <p className="p-3 text-sm text-slate-500">You&apos;re all caught up.</p>}
          {state.notifications.slice(0, 20).map((n) => (
            <Link key={n.id} href={n.caseId ? `/track/${n.caseId}` : "#"} onClick={() => setOpen(false)} className="block rounded-xl p-2.5 text-sm hover:bg-slate-50">
              <div className="text-ink-900">{n.text}</div>
              <div className="text-xs text-slate-400">{timeAgo(n.at, now)}</div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

function UserMenu() {
  const { session, logout } = useStore();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useOutsideClose(ref, () => setOpen(false));
  if (!session) return null;
  const initials = session.name
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen(!open)} className="flex items-center gap-2 rounded-xl py-1 pl-1 pr-2 hover:bg-slate-100" aria-haspopup="menu" aria-expanded={open}>
        <span className="grid h-8 w-8 place-items-center rounded-lg bg-leaf-600 text-xs font-bold text-white">{initials}</span>
        <span className="hidden max-w-[140px] truncate text-sm font-semibold sm:block">{session.name}</span>
        <ChevronDown className="h-4 w-4 text-slate-400" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-50 mt-2 w-64 rounded-2xl border border-slate-200 bg-white p-2 shadow-lift">
          <div className="border-b border-slate-100 px-3 pb-2 pt-1">
            <div className="truncate text-sm font-semibold">{session.name}</div>
            <div className="truncate text-xs text-slate-500">{session.email}</div>
            <div className="mt-1 inline-block rounded-full bg-leaf-100 px-2 py-0.5 text-[10px] font-bold uppercase text-leaf-700">{session.role}</div>
          </div>
          <Link role="menuitem" href="/account" onClick={() => setOpen(false)} className="mt-1 flex items-center gap-2 rounded-xl px-3 py-2 text-sm hover:bg-slate-50">
            <Settings className="h-4 w-4" /> Account settings
          </Link>
          <button
            role="menuitem"
            onClick={async () => {
              await logout();
              router.push("/login");
            }}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-red-700 hover:bg-red-50"
          >
            <LogOut className="h-4 w-4" /> Sign out
          </button>
        </div>
      )}
    </div>
  );
}

export default function Nav() {
  const path = usePathname();
  const { session, ready } = useStore();
  const t = useT();
  const { locale, setLocale } = useLocale();
  const [mobile, setMobile] = useState(false);
  useEffect(() => setMobile(false), [path]);

  const reportSite = APP_MODE !== "console";
  const staffSite = APP_MODE !== "report";
  const consoleHref = (p: string) => (APP_MODE === "report" ? `${CONSOLE_URL}${p}` : p);

  const links: { href: string; label: string; external?: boolean }[] = [];
  if (reportSite) {
    links.push({ href: "/report", label: t("nav.report") }, { href: "/track", label: t("nav.track") });
    if (path === "/") links.push({ href: "#how-it-works", label: t("nav.how") });
  }
  if (staffSite && session) {
    if (session.role === "ngo") links.push({ href: "/ngo", label: "Dashboard" });
    if (session.role === "vet") links.push({ href: "/vet", label: "Dashboard" });
    if (session.role === "volunteer") links.push({ href: "/volunteer", label: "Volunteer" });
    if (session.role === "admin") links.push({ href: "/admin", label: "Admin" });
  }
  if (APP_MODE === "console" && REPORT_URL) links.push({ href: REPORT_URL, label: "Public report site", external: true });

  const active = (h: string) => h.startsWith("/") && h !== "/" && path.startsWith(h);

  return (
    <header className="sticky top-0 z-[1000] border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
      <div className="page flex h-16 items-center gap-4">
        <Link href="/" aria-label="JeevRaksha home" className="flex items-center gap-2">
          <Logo />
          {APP_MODE === "console" && <span className="rounded-md bg-ink-900 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">Console</span>}
        </Link>
        <nav className="ml-4 hidden flex-1 items-center gap-1 md:flex" aria-label="Main">
          {links.map((l) =>
            l.external ? (
              <a key={l.href} href={l.href} className="rounded-lg px-3 py-2 text-sm font-medium text-ink-700 hover:bg-slate-100">
                {l.label} ↗
              </a>
            ) : (
              <Link key={l.href} href={l.href} className={`rounded-lg px-3 py-2 text-sm font-medium ${active(l.href) ? "bg-leaf-50 text-leaf-700" : "text-ink-700 hover:bg-slate-100"}`}>
                {l.label}
              </Link>
            ),
          )}
        </nav>
        <div className="ml-auto flex items-center gap-2 md:ml-0">
          {APP_MODE !== "console" && (
            <button
              onClick={() => setLocale(locale === "en" ? "hi" : "en")}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-ink-700 shadow-sm hover:bg-slate-50"
              aria-label="Change language"
              lang={locale === "en" ? "hi" : "en"}
            >
              {t("lang.switch")}
            </button>
          )}
          {staffSite && ready && session && (
            <>
              <NotificationBell />
              <UserMenu />
            </>
          )}
          {staffSite && ready && !session && (
            <>
              <Link href="/login" className="hidden rounded-xl px-3 py-2 text-sm font-semibold text-ink-700 hover:bg-slate-100 sm:block">
                Sign in
              </Link>
              <Link href="/register" className="rounded-xl bg-leaf-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-leaf-700">
                Register organisation
              </Link>
            </>
          )}
          {APP_MODE === "report" && (
            <>
              <a href={consoleHref("/login")} className="hidden rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-ink-700 shadow-sm hover:bg-slate-50 lg:block">
                {t("nav.responder")}
              </a>
              <Link href="/report" className="rounded-xl bg-paw-500 px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-paw-600">
                {t("nav.reportNow")}
              </Link>
            </>
          )}
          {APP_MODE === "all" && !session && (
            <Link href="/report" className="rounded-xl bg-paw-500 px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-paw-600">
              {t("nav.reportNow")}
            </Link>
          )}
          <button className="grid h-10 w-10 place-items-center rounded-xl hover:bg-slate-100 md:hidden" aria-label={mobile ? "Close menu" : "Open menu"} aria-expanded={mobile} onClick={() => setMobile(!mobile)}>
            {mobile ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>
      {mobile && (
        <nav className="border-t border-slate-100 bg-white px-4 py-3 md:hidden" aria-label="Mobile">
          {[...links, ...(APP_MODE === "report" ? [{ href: consoleHref("/login"), label: t("nav.responder") }] : [])].map((l) => (
            <a key={l.href + l.label} href={l.href} className="block rounded-lg px-3 py-2.5 text-sm font-medium text-ink-700 hover:bg-slate-50">
              {l.label}
            </a>
          ))}
        </nav>
      )}
    </header>
  );
}
