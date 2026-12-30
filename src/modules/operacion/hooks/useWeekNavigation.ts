"use client";

import { useSearchParams } from "next/navigation";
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
 * **`ProgramacionView` sigue con su propia copia**, porque además ofrece las semanas como lista para
 * copiarlas. Las dos leen el mismo `?semana`.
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
  /**
   * Guarda la semana en la URL (`?semana`), la misma que usa Programación: recargar la conserva y al
   * pasar a otra sub-pestaña se sigue mirando la misma. Un diálogo no la usa: la semana que elige es
   * suya y no la de la pantalla de atrás.
   */
  inUrl?: boolean;
}

/** El parámetro de la URL que lleva el lunes de la semana elegida. */
export const WEEK_PARAM = "semana";

function writeWeek(weekStart: IsoDate | null) {
  const next = new URLSearchParams(window.location.search);
  if (weekStart === null) next.delete(WEEK_PARAM);
  else next.set(WEEK_PARAM, weekStart);
  const query = next.toString();
  window.history.replaceState(null, "", query === "" ? window.location.pathname : `?${query}`);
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

export function useWeekNavigation({
  range,
  inUrl = false,
}: UseWeekNavigationOptions): WeekNavigation {
  // El lunes de hoy: el ancla de la que salen el tope, el piso y el botón "Esta semana".
  const [currentMonday, setCurrentMonday] = useState<IsoDate | null>(null);
  const [localWeek, setLocalWeek] = useState<IsoDate | null>(null);
  const weekParam = useSearchParams().get(WEEK_PARAM);

  // Se resuelve **después de montar**: `new Date()` en el render da un lunes distinto en el
  // servidor y en el navegador si sus zonas no coinciden, y eso es un desajuste de hidratación.
  useEffect(() => {
    const monday = toISODate(mondayOf(new Date()));
    setCurrentMonday(monday);
    setLocalWeek(monday);
  }, []);

  // Los límites se comparan como texto, que en `YYYY-MM-DD` ordena igual que la fecha.
  const floor =
    currentMonday === null ? null : toISODate(addWeeks(parseISODate(currentMonday), -range));
  const ceiling =
    currentMonday === null ? null : toISODate(addWeeks(parseISODate(currentMonday), range));

  // Una semana de la URL que no es un lunes al que se pueda navegar —un enlace viejo o escrito a mano—
  // cae en la de hoy.
  const isUsable =
    weekParam !== null &&
    floor !== null &&
    ceiling !== null &&
    weekParam >= floor &&
    weekParam <= ceiling &&
    /^\d{4}-\d{2}-\d{2}$/.test(weekParam) &&
    toISODate(mondayOf(parseISODate(weekParam))) === weekParam;
  const weekStart = !inUrl ? localWeek : isUsable ? weekParam : currentMonday;

  const setWeek = useCallback(
    (target: IsoDate | null) => {
      if (inUrl) writeWeek(target === currentMonday ? null : target);
      else setLocalWeek(target);
    },
    [inUrl, currentMonday],
  );
  const shiftWeek = useCallback(
    (weeks: number) => {
      if (weekStart !== null) setWeek(toISODate(addWeeks(parseISODate(weekStart), weeks)));
    },
    [weekStart, setWeek],
  );
  const goPrev = useCallback(() => shiftWeek(-1), [shiftWeek]);
  const goNext = useCallback(() => shiftWeek(1), [shiftWeek]);
  const goToCurrent = useCallback(() => setWeek(currentMonday), [setWeek, currentMonday]);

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
