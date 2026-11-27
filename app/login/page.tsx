"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { useStore } from "@/components/Store";
import { Card, Loading } from "@/components/ui";
import type { Role } from "@/lib/types";

function LoginInner() {
  const { state, ready, login } = useStore();
  const router = useRouter();
  const as = useSearchParams().get("as");
  if (!ready) return <Loading />;

  const go = (role: Role, orgId: string | undefined, name: string) => {
    login({ role, orgId, name });
    router.push(role === "ngo" ? "/ngo" : role === "vet" ? "/vet" : role === "admin" ? "/admin" : "/report");
  };
  const groups: { role: Role; title: string; orgs: { id?: string; name: string }[] }[] = [
    { role: "ngo", title: "NGO / Rescue team", orgs: state.orgs.filter((o) => o.kind === "ngo") },
    { role: "vet", title: "Veterinarian", orgs: state.orgs.filter((o) => o.kind === "vet") },
    { role: "admin", title: "Government / Admin", orgs: [{ name: "Animal Welfare Board - Admin" }] },
  ];
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-2xl font-bold">Sign in</h1>
      <p className="mb-4 mt-1 text-sm text-slate-600">
        Demo mode: pick a role to explore its dashboard. In production this is replaced by real authentication (email/OTP +
        organisation verification) - see the README.
      </p>
      <div className="space-y-4">
        {groups.map((g) => (
          <Card key={g.role} className={as === g.role ? "ring-2 ring-leaf-500" : ""}>
            <h2 className="mb-2 font-bold">{g.title}</h2>
            <div className="flex flex-wrap gap-2">
              {g.orgs.map((o) => (
                <button
                  key={o.id ?? "admin"}
                  onClick={() => go(g.role, o.id, o.name)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-left text-sm hover:border-leaf-500 hover:bg-leaf-50"
                >
                  {o.name}
                  {"verified" in o && !(o as { verified: boolean }).verified && <span className="ml-2 text-xs text-amber-600">(unverified)</span>}
                </button>
              ))}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

export default function Login() {
  return (
    <Suspense fallback={<Loading />}>
      <LoginInner />
    </Suspense>
  );
}
