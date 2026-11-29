"use client";
import { Plus, X } from "lucide-react";
import { useState } from "react";

/** Small list editor: type a value, press Enter or Add. Used for rescuers and vehicles. */
export default function TagInput({
  label,
  values,
  onChange,
  placeholder,
  max = 25,
  hint,
}: {
  label: string;
  values: string[];
  onChange: (v: string[]) => void;
  placeholder?: string;
  max?: number;
  hint?: string;
}) {
  const [text, setText] = useState("");
  const add = () => {
    const v = text.trim();
    if (!v || values.includes(v) || values.length >= max) return;
    onChange([...values, v]);
    setText("");
  };
  return (
    <div>
      <label>{label}</label>
      <div className="flex gap-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          placeholder={placeholder}
          maxLength={80}
          aria-label={`Add to ${label}`}
        />
        <button type="button" onClick={add} className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-leaf-50 px-3.5 text-sm font-semibold text-leaf-700 hover:bg-leaf-100">
          <Plus className="h-4 w-4" /> Add
        </button>
      </div>
      {hint && <p className="mt-1 text-xs text-ink-500">{hint}</p>}
      {values.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-2">
          {values.map((v) => (
            <li key={v} className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white py-1 pl-3 pr-1.5 text-sm shadow-sm">
              {v}
              <button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(values.filter((x) => x !== v))} className="grid h-5 w-5 place-items-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                <X className="h-3 w-3" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
