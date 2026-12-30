"use client";

import { cn } from "@/lib/utils/cn";
import { useNowTick } from "@/lib/hooks/useNowTick";

type SegmentTone = "main" | "alt" | "orange" | "green" | "blue";

interface Segment {
  start: number;
  hours: number;
  tone: SegmentTone;
}

const seg = (start: number, hours: number, tone: SegmentTone): Segment => ({ start, hours, tone });

// Dibujo decorativo, no datos: ninguna fila es la programación de un agente. Horas del día, 0 a 24.
const DAY_ROWS: Segment[][] = [
  [seg(6, 3, "main"), seg(9, 0.5, "orange"), seg(9.5, 3, "main"), seg(12.5, 1, "green"), seg(13.5, 1.5, "main")],
  [seg(7, 2, "alt"), seg(9, 2, "main"), seg(11, 0.5, "orange"), seg(11.5, 4, "main")],
  [seg(0, 4, "alt"), seg(4, 0.5, "orange"), seg(4.5, 1.5, "alt"), seg(22, 2, "alt")],
  [seg(8, 4, "main"), seg(12, 1, "green"), seg(13, 2, "blue"), seg(15, 2, "main")],
  [seg(13, 3, "main"), seg(16, 0.5, "orange"), seg(16.5, 3, "main"), seg(19.5, 1.5, "alt")],
  [seg(6, 2.5, "alt"), seg(8.5, 1.5, "blue"), seg(10, 0.5, "orange"), seg(10.5, 4, "main")],
  [seg(14, 4, "main"), seg(18, 1, "green"), seg(19, 3, "main")],
  [seg(9, 3, "alt"), seg(12, 0.5, "orange"), seg(12.5, 5.5, "main")],
  [seg(1, 5, "alt"), seg(6, 0.5, "orange"), seg(6.5, 2, "alt")],
  [seg(10, 2, "blue"), seg(12, 3, "main"), seg(15, 0.5, "orange"), seg(15.5, 3, "main")],
];

// Los tonos de color son los de la paleta de actividades del módulo (T-009).
const TONE_CLASSES: Record<SegmentTone, string> = {
  main: "bg-[var(--accent-200)]",
  alt: "bg-[var(--accent-400)]",
  orange: "bg-amber-500",
  green: "bg-green-500",
  blue: "bg-blue-400",
};

const HOUR_MARKS = ["00", "04", "08", "12", "16", "20", "24"];
const MINUTES_PER_DAY = 24 * 60;

const percentOfDay = (hours: number): string => `${(hours / 24) * 100}%`;

export function DayPattern() {
  const now = useNowTick();
  const nowPercent =
    now === null ? null : ((now.getHours() * 60 + now.getMinutes()) / MINUTES_PER_DAY) * 100;

  return (
    <div aria-hidden="true" className="flex flex-1 flex-col gap-2">
      <div className="flex justify-between text-xs tabular-nums text-[var(--neutral-700)]">
        {HOUR_MARKS.map((mark) => (
          <span key={mark}>{mark}</span>
        ))}
      </div>

      <div className="relative flex flex-1 flex-col border border-[var(--divider)] bg-[linear-gradient(90deg,var(--divider)_1px,transparent_1px)] bg-[length:16.6667%_100%]">
        {DAY_ROWS.map((segments, rowIndex) => (
          <div
            key={rowIndex}
            className="relative flex-1 border-b border-[var(--accent-800)] last:border-b-0"
          >
            {segments.map(({ start, hours, tone }) => (
              <div
                key={start}
                className={cn(
                  "anim-grow absolute inset-y-[22%] border-r-2 border-[var(--accent-900)]",
                  TONE_CLASSES[tone]
                )}
                style={{ left: percentOfDay(start), width: percentOfDay(hours) }}
              />
            ))}
          </div>
        ))}

        {nowPercent !== null && (
          <div
            className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-[var(--bg)]"
            style={{ left: `${nowPercent}%` }}
          />
        )}
      </div>
    </div>
  );
}
