"use client";
import { RefreshCw, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-amber-100 text-amber-600"><TriangleAlert className="h-8 w-8" /></span>
      <h1 className="mt-5 text-2xl font-extrabold">Something went wrong</h1>
      <p className="mt-2 text-ink-500">We hit an unexpected problem. Your data is safe. Please try again, and if it keeps happening, tell us the code below.</p>
      {error.digest && <p className="mt-3 inline-block rounded-lg bg-slate-100 px-3 py-1 font-mono text-xs text-slate-600">Error code: {error.digest}</p>}
      <div className="mt-6 flex justify-center gap-3">
        <button onClick={reset} className="inline-flex items-center gap-2 rounded-xl bg-leaf-600 px-5 py-3 font-semibold text-white shadow-sm hover:bg-leaf-700"><RefreshCw className="h-4 w-4" /> Try again</button>
        <Link href="/" className="rounded-xl border border-slate-300 bg-white px-5 py-3 font-semibold hover:bg-slate-50">Home</Link>
      </div>
      <p className="mt-6 text-xs text-ink-500">Seeing an injured animal right now? Call your local animal helpline or nearest veterinarian.</p>
    </div>
  );
}
