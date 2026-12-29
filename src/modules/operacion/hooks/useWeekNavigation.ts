"use client";

import { useCallback, useEffect, useState } from "react";

import { addWeeks, mondayOf, parseISODate, toISODate } from "@/lib/utils/week";

import { DAYS_PER_WEEK, weekDatesOf } from "../engine/week";
import type { IsoDate } from "../types/primitives";
import { formatDateRangeLabel } from "../utils/format";

/**
 * Navegación por semanas, compartida por las pantallas que muestran una semana a la vez.
 *
 * Está en un hook y no dentro de `WeekSelector` porque el `weekStart` es lo que la pantalla usa
 * para pedir los datos: el selector es markup, y el estado lo necesita quien orquesta.
 *
 * Hoy lo usa sólo `MiHorarioView`. **`ProgramacionView` sigue con su propia copia** —su `weekLabel`
 * local, su `useState` del lunes y sus propios límites— y migrarla es trabajo aparte: es la pantalla
 * de la grilla y la toca BL-06. Hasta que eso pase, los límites de semana están definidos en dos
 * lugares, y éste es el que vale.
 */
interface UseWeekNavigationOptions {
  /**
   * Cuántas semanas se puede avanzar y retroceder desde la semana de hoy.
   *
   * El tope lo pone el cliente porque nadie más puede: cuál es la última semana publicada lo sabe
   * el backend y no viaja en ninguna respuesta. Hacia adelante el agente va a encontrar semanas sin
   * publicar, y el 403 se lo dice con su propio copy.
   */
  range: number;
}

export interface WeekNavigation {
  /** El lunes de la semana visible. `null` en el render del servidor y hasta que monta. */
  weekStart: IsoDate | null;
  /** El rango de la semana ya escrito: "16/11/2026 – 22/11/2026". */
  label: string;
  canGoPrev: boolean;
  canGoNext: boolean;
  /** Si tiene sentido ofrecer "Esta semana": hay semana y no es la de hoy. */
  canGoToCurrent: boolean;
  goPrev: () => void;
  goNext: () => void;
  goToCurrent: () => void;
}

/** Placeholder de la etiqueta mientras el lunes no se resolvió. */
const PENDING_LABEL = "…";

export function useWeekNavigation({ range }: UseWeekNavigationOptions): WeekNavigation {
  // El lunes de hoy: el ancla de la que salen el tope, el piso y el botón "Esta semana".
  const [currentMonday, setCurrentMonday] = useState<IsoDate | null>(null);
  const [weekStart, setWeekStart] = useState<IsoDate | null>(null);

  // Se resuelve **después de montar**: `new Date()` en el render da un lunes distinto en el
  // servidor y en el navegador si sus zonas no coinciden, y eso es un desajuste de hidratación.
  useEffect(() => {
    const monday = toISODate(mondayOf(new Date()));
    setCurrentMonday(monday);
    setWeekStart(monday);
  }, []);

  const shiftWeek = useCallback((weeks: number) => {
    setWeekStart((current) =>
      current === null ? current : toISODate(addWeeks(parseISODate(current), weeks)),
    );
  }, []);

  const goPrev = useCallback(() => shiftWeek(-1), [shiftWeek]);
  const goNext = useCallback(() => shiftWeek(1), [shiftWeek]);
  const goToCurrent = useCallback(() => setWeekStart(currentMonday), [currentMonday]);

  // Los límites se comparan como texto, que en `YYYY-MM-DD` ordena igual que la fecha.
  const floor =
    currentMonday === null ? null : toISODate(addWeeks(parseISODate(currentMonday), -range));
  const ceiling =
    currentMonday === null ? null : toISODate(addWeeks(parseISODate(currentMonday), range));

  return {
    weekStart,
    label:
      weekStart === null
        ? PENDING_LABEL
        : formatDateRangeLabel(weekStart, weekDatesOf(weekStart)[DAYS_PER_WEEK - 1]),
    canGoPrev: weekStart !== null && floor !== null && weekStart > floor,
    canGoNext: weekStart !== null && ceiling !== null && weekStart < ceiling,
    canGoToCurrent: weekStart !== null && weekStart !== currentMonday,
    goPrev,
    goNext,
    goToCurrent,
  };
}
