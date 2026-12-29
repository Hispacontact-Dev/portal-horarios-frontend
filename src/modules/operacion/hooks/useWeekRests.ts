"use client";

import { useCallback, useMemo } from "react";

import type { ClassifiedError } from "@/lib/api/errors";
import { useAsyncResource } from "@/lib/hooks/useAsyncResource";

import { listRests } from "../api/rests";
import type { RestsByDay } from "../types/rest";

/**
 * Los descansos de una campaña en una semana (T-042).
 *
 * **Una lectura y nada más**: a diferencia de `useShiftMatrix`, acá no hay que cruzar la
 * programación, porque el dato que la pantalla muestra es el descanso mismo. Quién lo pinta es
 * `buildRestMatrix`, que además necesita el maestro de agentes para los nombres; eso lo lee la vista
 * con `useAgents`, igual que la matriz de turnos.
 *
 * **Es de solo lectura.** Asignar es T-043, hacerlo en lote T-044 y modificar T-045: ninguna de las
 * tres cuelga de este hook, así que no expone escritura.
 *
 * ```tsx
 * const rests = useWeekRests(campaignId, weekStart);
 * ```
 */
export interface WeekRestsState {
  /** Los descansos de la semana, o `null` mientras no haya ninguna lectura de **esta** semana. */
  rests: readonly RestsByDay[] | null;
  /** La primera lectura está en viaje: no hay nada que pintar todavía. */
  isLoading: boolean;
  /** Hay datos en pantalla y además se está pidiendo la versión nueva. */
  isRevalidating: boolean;
  error: ClassifiedError | null;
  reload: () => void;
}

export function useWeekRests(campaignId: string, weekStart: string): WeekRestsState {
  const resource = useAsyncResource(
    useCallback(
      (signal: AbortSignal) => listRests(campaignId, weekStart, signal),
      [campaignId, weekStart],
    ),
    [campaignId, weekStart],
    // Una semana en la que nadie descansa no es un vacío que haya que mostrar: es una semana sin
    // descansos repartidos, y la matriz se pinta igual con sus siete columnas en cero. Mismo criterio
    // que `useShiftMatrix`, que lee lo mismo.
    { isEmpty: () => false },
  );

  const data = resource.state.status === "error" ? null : resource.state.data;

  /**
   * Los descansos **de esta semana**, o `null` si todavía no llegaron.
   *
   * `useAsyncResource` conserva los datos de la clave anterior mientras pide la nueva, y los
   * descansos de otra semana son fechas que no están en ésta: pintarlos mostraría una semana vacía
   * con los conteos de la anterior. Se comprueba contra el lunes porque la respuesta trae los siete
   * días, también los vacíos; un arreglo vacío se acepta como respuesta buena. Mismo cuidado que
   * `useShiftMatrix` y `useAgentRestDays`.
   */
  const rests = useMemo(() => {
    if (data === null) return null;
    if (data.length === 0) return data;
    return data.some((it) => it.date === weekStart) ? data : null;
  }, [data, weekStart]);

  return {
    rests,
    isLoading: rests === null && resource.state.status !== "error",
    isRevalidating: rests !== null && resource.state.status === "loading",
    error: resource.state.status === "error" ? resource.state.error : null,
    reload: resource.refresh,
  };
}
