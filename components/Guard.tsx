"use client";
import Link from "next/link";
import type { Role } from "@/lib/types";
import { useStore } from "./Store";
import { Loading } from "./ui";

/** Role-based access gate. Renders children only when the session has the right role. */
export default function Guard({ role, children }: { role: Role; children: (orgId?: string) => React.ReactNode }) {
  const { session, ready } = useStore();
  if (!ready) return <Loading />;
  if (!session || session.role !== role) {
    return (
      <div className="mx-auto max-w-md rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <div className="text-4xl" aria-hidden>🔒</div>
        <h1 className="mt-2 text-xl font-bold">Restricted area</h1>
        <p className="mt-1 text-sm text-slate-600">
          This page is only available to <b>{role === "ngo" ? "NGO" : role === "vet" ? "veterinarian" : role}</b> accounts.
        </p>
        <Link href={`/login?as=${role}`} className="mt-4 inline-block rounded-lg bg-leaf-600 px-4 py-2 font-semibold text-white">
          Sign in as {role}
        </Link>
      </div>
    );
  }
  return <>{children(session.orgId)}</>;
}
