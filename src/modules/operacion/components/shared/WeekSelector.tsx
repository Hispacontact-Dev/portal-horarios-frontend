"use client";

import { cn } from "@/lib/utils/cn";

import type { WeekNavigation } from "../../hooks/useWeekNavigation";

/**
 * Selector de semana: atrás, adelante y volver a la semana de hoy.
 *
 * Es markup y nada más. El estado y los límites los tiene `useWeekNavigation`, porque el
 * `weekStart` es lo que la pantalla usa para pedir los datos; acá sólo se pinta lo que el hook ya
 * resolvió.
 *
 * ```tsx
 * const week = useWeekNavigation({ range: 8 });
 * // …
 * <WeekSelector navigation={week} />
 * {week.weekStart !== null && <MyWeekPanel weekStart={week.weekStart} />}
 * ```
 */
interface WeekSelectorProps {
  navigation: WeekNavigation;
  /** Clases del contenedor, para que la pantalla decida el panel que lo envuelve. */
  className?: string;
}

// Las dos flechas comparten todo menos el glifo y el handler.
const ARROW_CLASS =
  "h-[38px] w-[38px] text-[var(--accent-700)] hover:bg-[var(--accent-100)] disabled:opacity-45";

export function WeekSelector({ navigation, className }: WeekSelectorProps) {
  const { label, canGoPrev, canGoNext, canGoToCurrent, goPrev, goNext, goToCurrent } = navigation;

  return (
    <div className={cn("flex flex-wrap items-center gap-1", className)}>
      <button
        type="button"
        onClick={goPrev}
        disabled={!canGoPrev}
        aria-label="Semana anterior"
        className={ARROW_CLASS}
      >
        ◀
      </button>

      {/* `aria-live`: quien navega con lector de pantalla mueve el foco en la flecha y necesita que
          el cambio de semana se anuncie solo, porque la etiqueta no está dentro del botón. */}
      <span aria-live="polite" className="min-w-[150px] text-center text-sm sm:min-w-[180px]">
        {label}
      </span>

      <button
        type="button"
        onClick={goNext}
        disabled={!canGoNext}
        aria-label="Semana siguiente"
        className={ARROW_CLASS}
      >
        ▶
      </button>

      <button
        type="button"
        onClick={goToCurrent}
        disabled={!canGoToCurrent}
        className="ml-2 h-[38px] border border-[var(--accent)] px-4 text-sm text-[var(--accent-700)] hover:bg-[var(--accent-100)] disabled:opacity-45"
      >
        Esta semana
      </button>
    </div>
  );
}
