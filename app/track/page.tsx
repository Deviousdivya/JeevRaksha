"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Btn, Card } from "@/components/ui";

export default function TrackIndex() {
  const router = useRouter();
  const [id, setId] = useState("");
  return (
    <div className="mx-auto max-w-md">
      <Card>
        <h1 className="text-2xl font-bold">Track a case</h1>
        <p className="mb-4 mt-1 text-sm text-slate-600">Enter the case ID you received when you reported (it looks like <span className="font-mono">JR-AB12CD</span>).</p>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (id.trim()) router.push(`/track/${encodeURIComponent(id.trim().toUpperCase())}`);
          }}
        >
          <input aria-label="Case ID" value={id} onChange={(e) => setId(e.target.value)} placeholder="JR-XXXXXX" maxLength={20} className="font-mono" />
          <Btn type="submit">Track</Btn>
        </form>
      </Card>
    </div>
  );
}
