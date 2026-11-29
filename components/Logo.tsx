import { PawPrint } from "lucide-react";

export function LogoMark({ size = 36 }: { size?: number }) {
  return (
    <span
      className="grid shrink-0 place-items-center rounded-xl bg-gradient-to-br from-leaf-500 to-leaf-700 text-white shadow-sm"
      style={{ width: size, height: size }}
      aria-hidden
    >
      <PawPrint style={{ width: size * 0.55, height: size * 0.55 }} />
    </span>
  );
}

export default function Logo() {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark />
      <span className="text-lg font-extrabold tracking-tight text-ink-900">
        Jeev<span className="text-leaf-600">Raksha</span>
      </span>
    </span>
  );
}
