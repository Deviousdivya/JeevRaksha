import { Compass } from "lucide-react";
import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-leaf-100 text-leaf-700"><Compass className="h-8 w-8" /></span>
      <h1 className="mt-5 text-2xl font-extrabold">Page not found</h1>
      <p className="mt-2 text-ink-500">That page doesn&apos;t exist or has moved. If you were trying to follow a case, check the case ID and try again.</p>
      <div className="mt-6 flex justify-center gap-3">
        <Link href="/" className="rounded-xl bg-leaf-600 px-5 py-3 font-semibold text-white shadow-sm hover:bg-leaf-700">Go home</Link>
        <Link href="/track" className="rounded-xl border border-slate-300 bg-white px-5 py-3 font-semibold hover:bg-slate-50">Track a case</Link>
      </div>
    </div>
  );
}
