import { WifiOff } from "lucide-react";
import Link from "next/link";

export const metadata = { title: "You're offline" };

export default function Offline() {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-slate-100 text-slate-500"><WifiOff className="h-8 w-8" /></span>
      <h1 className="mt-5 text-2xl font-extrabold">You&apos;re offline</h1>
      <p className="mt-2 text-ink-500">
        No connection right now. If you&apos;re reporting an animal, you can still fill in the report - it will be saved on your phone and sent automatically the moment you&apos;re back online.
      </p>
      <Link href="/report" className="mt-6 inline-block rounded-xl bg-paw-500 px-6 py-3 font-bold text-white shadow-sm hover:bg-paw-600">Write a report offline</Link>
    </div>
  );
}
