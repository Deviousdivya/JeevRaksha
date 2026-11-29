"use client";
import Link from "next/link";
import { useT } from "@/lib/i18n";
import { APP_MODE, CONSOLE_URL, REPORT_URL } from "@/lib/mode";
import { LogoMark } from "./Logo";

export default function Footer() {
  const t = useT();
  const report = APP_MODE !== "console";
  const consoleHref = (p: string) => (APP_MODE === "report" ? `${CONSOLE_URL}${p}` : p);
  return (
    <footer className="mt-16 border-t border-slate-200 bg-white">
      <div className="page grid gap-8 py-10 md:grid-cols-4">
        <div className="md:col-span-2">
          <div className="flex items-center gap-2.5">
            <LogoMark size={32} />
            <span className="text-lg font-extrabold">
              Jeev<span className="text-leaf-600">Raksha</span>
            </span>
          </div>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-ink-500">{t("foot.blurb")}</p>
        </div>
        <div>
          <h3 className="text-sm font-bold">{t("foot.citizens")}</h3>
          <ul className="mt-3 space-y-2 text-sm text-ink-500">
            {report ? (
              <>
                <li><Link className="hover:text-leaf-700" href="/report">{t("nav.report")}</Link></li>
                <li><Link className="hover:text-leaf-700" href="/track">{t("nav.track")}</Link></li>
              </>
            ) : (
              <li><a className="hover:text-leaf-700" href={REPORT_URL || "#"}>Public report site</a></li>
            )}
          </ul>
        </div>
        <div>
          <h3 className="text-sm font-bold">{t("foot.responders")}</h3>
          <ul className="mt-3 space-y-2 text-sm text-ink-500">
            <li><a className="hover:text-leaf-700" href={consoleHref("/register")}>{t("cta.register")}</a></li>
            <li><a className="hover:text-leaf-700" href={consoleHref("/login")}>{t("cta.signin")}</a></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-slate-100">
        <div className="page flex flex-wrap items-center justify-between gap-3 py-4">
          <p className="max-w-3xl text-xs leading-relaxed text-slate-500">{t("foot.emergency")}</p>
          <p className="flex gap-4 text-xs font-medium text-slate-500">
            <Link className="hover:text-leaf-700" href="/privacy">{t("foot.privacy")}</Link>
            <Link className="hover:text-leaf-700" href="/terms">{t("foot.terms")}</Link>
          </p>
        </div>
      </div>
    </footer>
  );
}
