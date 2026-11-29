import Link from "next/link";
import { APP_MODE, CONSOLE_URL, REPORT_URL } from "@/lib/mode";
import { LogoMark } from "./Logo";

export default function Footer() {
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
          <p className="mt-3 max-w-md text-sm leading-relaxed text-ink-500">
            A coordination platform that connects citizens with verified NGOs, veterinarians, shelters and authorities, so every animal in need is reached faster and followed until recovery.
          </p>
        </div>
        <div>
          <h3 className="text-sm font-bold">For citizens</h3>
          <ul className="mt-3 space-y-2 text-sm text-ink-500">
            {report ? (
              <>
                <li><Link className="hover:text-leaf-700" href="/report">Report an animal</Link></li>
                <li><Link className="hover:text-leaf-700" href="/track">Track a case</Link></li>
              </>
            ) : (
              <li><a className="hover:text-leaf-700" href={REPORT_URL || "#"}>Public report site</a></li>
            )}
          </ul>
        </div>
        <div>
          <h3 className="text-sm font-bold">For responders</h3>
          <ul className="mt-3 space-y-2 text-sm text-ink-500">
            <li><a className="hover:text-leaf-700" href={consoleHref("/register")}>Register your organisation</a></li>
            <li><a className="hover:text-leaf-700" href={consoleHref("/login")}>Sign in to the console</a></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-slate-100">
        <p className="page py-4 text-xs leading-relaxed text-slate-500">
          In an emergency, call your local animal helpline or veterinarian. Never put yourself at risk to rescue an animal. JeevRaksha is a coordination tool and does not replace emergency services.
        </p>
      </div>
    </footer>
  );
}
