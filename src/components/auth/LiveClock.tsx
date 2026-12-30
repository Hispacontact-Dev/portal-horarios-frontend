"use client";

import { useNowTick } from "@/lib/hooks/useNowTick";
import { cn } from "@/lib/utils/cn";

export function LiveClock() {
  const now = useNowTick(1000);

  const pad = (n: number) => String(n).padStart(2, "0");

  // Sin hora todavía (servidor y primer render) el reloj ocupa su lugar pero no se ve: así nada
  // se mueve cuando aparece.
  return (
    <div className={cn("flex flex-none flex-col gap-2.5", now === null && "invisible")}>
      <div className="font-heading flex items-baseline text-[clamp(40px,5.8vw,84px)] font-semibold leading-[.9] tracking-[-.02em] tabular-nums">
        <span>{now === null ? "00" : pad(now.getHours())}</span>
        <span className="text-[var(--accent)]" style={{ animation: "blink 1s steps(1) infinite" }}>
          :
        </span>
        <span>{now === null ? "00" : pad(now.getMinutes())}</span>
      </div>
      <div className="relative h-[2px] w-full bg-[var(--divider)]">
        <div
          className="absolute inset-0 origin-left bg-[var(--accent)] transition-transform duration-1000 ease-linear"
          style={{ transform: `scaleX(${(now?.getSeconds() ?? 0) / 59})` }}
        />
      </div>
    </div>
  );
}
