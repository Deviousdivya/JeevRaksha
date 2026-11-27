"use client";
import Link from "next/link";
import type { Role } from "@/lib/types";
import { useStore } from "./Store";
import { Loading } from "./ui";

/**
 * Convenience gate for the UI. Real enforcement is on the server: every staff API checks the signed
 * session cookie, so bypassing this component reveals nothing.
 */
export default function Guard({ role, children }: { role: Role; children: (orgId: string) => React.ReactNode }) {
  const { session, ready } = useStore();
  if (!ready) return <Loading />;
  if (!session || session.role !== role) {
    return (
      <div className="mx-auto max-w-md rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <div className="text-4xl" aria-hidden>🔒</div>
        <h1 className="mt-2 text-xl font-bold">Restricted area</h1>
        <p className="mt-1 text-sm text-slate-600">
          {session ? `You are signed in as ${session.role}, but this page is for ${role} accounts.` : `Please sign in with your ${role === "ngo" ? "NGO" : role} account.`}
        </p>
        <Link href="/login" className="mt-4 inline-block rounded-lg bg-leaf-600 px-4 py-2 font-semibold text-white">
          Go to sign in
        </Link>
      </div>
    );
  }
  return <>{children(session.orgId)}</>;
}
