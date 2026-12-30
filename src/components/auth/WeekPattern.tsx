"use client";

import { WEEKDAY_ORDER, WEEKDAY_SHORT_LABELS } from "@/lib/utils/constants";
import { cn } from "@/lib/utils/cn";
import { useNowTick } from "@/lib/hooks/useNowTick";

type BarTone = "strong" | "soft" | "off";

interface Bar {
  top: number;
  height: number;
  tone: BarTone;
}

const bar = (top: number, height: number, tone: BarTone): Bar => ({ top, height, tone });

// Dibujo decorativo, no datos: ninguna barra es el horario de nadie. Una columna por día, en %.
const WEEK_BARS: Bar[][] = [
  [bar(7, 49, "strong"), bar(23, 54, "soft"), bar(7, 49, "strong")],
  [bar(7, 49, "strong"), bar(23, 54, "strong"), bar(39, 56, "soft")],
  [bar(7, 49, "soft"), bar(23, 54, "strong"), bar(7, 49, "strong")],
  [bar(7, 49, "strong"), bar(23, 54, "soft"), bar(39, 56, "strong")],
  [bar(7, 40, "strong"), bar(23, 45, "strong"), bar(7, 49, "soft")],
  [bar(7, 31, "soft"), bar(23, 54, "off"), bar(23, 54, "off")],
  [bar(7, 49, "off"), bar(23, 54, "off"), bar(7, 31, "soft")],
];

const TONE_CLASSES: Record<BarTone, string> = {
  strong: "bg-[var(--accent)]",
  soft: "bg-[var(--accent-300)]",
  off: "border border-[var(--accent-300)]",
};

export function WeekPattern() {
  const now = useNowTick();
  const todayIndex = now === null ? null : (now.getDay() + 6) % 7;

  return (
    <div
      aria-hidden="true"
      className="grid flex-1 grid-cols-7 border-l border-t border-[var(--divider)]"
    >
      {WEEKDAY_ORDER.map((weekday, dayIndex) => (
        <div
          key={weekday}
          className={cn(
            "flex flex-col border-b border-r border-[var(--divider)]",
            dayIndex === todayIndex && "bg-[var(--accent-200)]"
          )}
        >
          <span className="font-heading py-2 text-center text-[17px] font-semibold text-[var(--accent-800)]">
            {WEEKDAY_SHORT_LABELS[weekday]}
          </span>
          <div className="relative mx-[10%] flex-1">
            {WEEK_BARS[dayIndex].map(({ top, height, tone }, barIndex) => (
              <div
                key={barIndex}
                className={cn("absolute w-[28%]", TONE_CLASSES[tone])}
                style={{ left: `${barIndex * 36}%`, top: `${top}%`, height: `${height}%` }}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
