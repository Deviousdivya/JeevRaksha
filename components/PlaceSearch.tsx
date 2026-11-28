"use client";
import { useEffect, useId, useRef, useState } from "react";

export interface FoundPlace {
  label: string;
  short: string;
  lat: number;
  lng: number;
  kind: string;
}

interface Props {
  onSelect: (p: FoundPlace) => void;
  /** bias results toward this point (the user's area / current map centre) */
  near?: { lat: number; lng: number };
  placeholder?: string;
}

/** Address / landmark autocomplete backed by /api/geo/search. Keyboard accessible (combobox pattern). */
export default function PlaceSearch({ onSelect, near, placeholder = "Search address, area or landmark…" }: Props) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<FoundPlace[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [state, setState] = useState<"idle" | "loading" | "empty" | "error">("idle");
  const listId = useId();
  const wrap = useRef<HTMLDivElement>(null);
  const skip = useRef(false);

  useEffect(() => {
    if (skip.current) {
      skip.current = false;
      return;
    }
    if (q.trim().length < 3) {
      setResults([]);
      setState("idle");
      return;
    }
    const ctl = new AbortController();
    setState("loading");
    const t = setTimeout(async () => {
      try {
        const nearQ = near ? `&near=${near.lat.toFixed(2)},${near.lng.toFixed(2)}` : "";
        const r = await fetch(`/api/geo/search?q=${encodeURIComponent(q.trim())}${nearQ}`, { signal: ctl.signal });
        if (!r.ok) throw new Error();
        const d = (await r.json()) as { places: FoundPlace[] };
        setResults(d.places);
        setState(d.places.length ? "idle" : "empty");
        setOpen(true);
        setActive(-1);
      } catch (e) {
        if ((e as Error)?.name !== "AbortError") setState("error");
      }
    }, 350);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  useEffect(() => {
    const close = (e: MouseEvent) => !wrap.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  function choose(p: FoundPlace) {
    skip.current = true;
    setQ(p.short);
    setOpen(false);
    onSelect(p);
  }

  return (
    <div ref={wrap} className="relative">
      <div className="relative">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden>🔍</span>
        <input
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          aria-label="Search for a place"
          value={q}
          placeholder={placeholder}
          autoComplete="off"
          className="!pl-9 !pr-9"
          onChange={(e) => setQ(e.target.value)}
          onFocus={() => results.length && setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setOpen(true);
              setActive((a) => Math.min(results.length - 1, a + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(0, a - 1));
            } else if (e.key === "Enter" && open && results[active >= 0 ? active : 0]) {
              e.preventDefault();
              choose(results[active >= 0 ? active : 0]);
            } else if (e.key === "Escape") setOpen(false);
          }}
        />
        {state === "loading" && <span className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin rounded-full border-2 border-slate-300 border-t-leaf-600" aria-label="Searching" />}
        {q && state !== "loading" && (
          <button type="button" aria-label="Clear search" className="absolute right-2 top-1/2 -translate-y-1/2 px-1 text-slate-400 hover:text-slate-700" onClick={() => { setQ(""); setResults([]); setOpen(false); }}>✕</button>
        )}
      </div>
      {open && (
        <ul id={listId} role="listbox" className="absolute z-[1100] mt-1 max-h-72 w-full overflow-auto rounded-xl border border-slate-200 bg-white py-1 shadow-xl">
          {results.map((p, i) => (
            <li
              key={`${p.lat},${p.lng},${i}`}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => { e.preventDefault(); choose(p); }}
              className={`flex cursor-pointer gap-2 px-3 py-2 text-sm ${i === active ? "bg-leaf-50" : ""}`}
            >
              <span aria-hidden className="mt-0.5">📍</span>
              <span><span className="block font-medium text-slate-800">{p.short}</span><span className="block text-xs text-slate-500">{p.label}</span></span>
            </li>
          ))}
          {state === "empty" && <li className="px-3 py-2 text-sm text-slate-500">No matching places. Try a nearby landmark or tap the map.</li>}
        </ul>
      )}
      {state === "error" && <p className="mt-1 text-xs text-amber-700">Search is unavailable right now - tap the map or use GPS instead.</p>}
    </div>
  );
}
