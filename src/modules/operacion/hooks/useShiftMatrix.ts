"use client";

import { useCallback, useMemo } from "react";

import type { ClassifiedError } from "@/lib/api/errors";
import { useAsyncAction } from "@/lib/hooks/useAsyncAction";
import { useAsyncResource } from "@/lib/hooks/useAsyncResource";

import { listRests } from "../api/rests";
import { assignShift, removeShifts } from "../api/shifts";
import type { IsoDate } from "../types/primitives";
import type { WeekPublicationState } from "../types/publication";
import type { ShiftAssignmentResult, ShiftRemovalResult, ShiftTemplate } from "../types/shift";
import {
  buildMatrixAssignmentInput,
  buildShiftMatrix,
  datesForTemplate,
  type ShiftMatrix,
} from "../utils/shiftMatrix";
import { useWeekProgram } from "./useWeekProgram";

/**
 * La matriz semanal de turnos y la asignación sobre ella (T-038).
 *
 * **Dos lecturas por semana.** La programación trae la jornada de cada agente-día y los descansos
 * vienen de `GET /descansos`, porque un día de descanso llega con `shift: null`, igual que un día sin
 * turno (ver `buildShiftMatrix`). Sin la segunda lectura, la matriz resaltaría como hueco a quien
 * está descansando.
 *
 * **La semana viaja por la caché del módulo** (`useWeekProgram`): es la misma clave que usa la
 * grilla, así que corregir un turno acá deja la semana al día también allá.
 *
 * ```tsx
 * const matrix = useShiftMatrix(campaignId, weekStart);
 * await matrix.assign(agentIds, dates, template);
 * ```
 */
export interface ShiftMatrixState {
  /** La matriz ya cruzada, o `null` mientras no haya semana cargada. */
  matrix: ShiftMatrix | null;
  /** El estado de publicación de la semana, o `null` si todavía no llegó. */
  weekState: WeekPublicationState | null;
  /** La primera lectura de la semana está en viaje: no hay nada que pintar todavía. */
  isLoading: boolean;
  /** Hay matriz en pantalla y además se está pidiendo la versión nueva. */
  isRevalidating: boolean;
  /** El error de la lectura de la semana, o `null`. Es el que deja la pantalla sin datos. */
  error: ClassifiedError | null;
  /**
   * Los descansos no se pudieron leer, pero la semana sí.
   *
   * Se informa en vez de tragarse: sin ellos, los días de descanso se ven como días sin turno, y la
   * pantalla tiene que poder decir que ese resaltado puede estar de más en vez de afirmar un hueco
   * que capaz no existe.
   */
  restsError: ClassifiedError | null;
  /** Hay una asignación o una quita en viaje. */
  isSaving: boolean;
  /** El error de la última asignación, o `null`. */
  assignError: ClassifiedError | null;
  /** El error de la última quita, o `null`. */
  removeError: ClassifiedError | null;
  /** Asigna un turno a esos agentes en esos días. Devuelve qué alcanzó, o `null` si falló. */
  assign: (
    agentIds: readonly string[],
    dates: readonly IsoDate[],
    template: ShiftTemplate,
  ) => Promise<ShiftAssignmentResult | null>;
  /** Quita el turno de esos agentes en esos días. Devuelve qué alcanzó, o `null` si falló. */
  remove: (
    agentIds: readonly string[],
    dates: readonly IsoDate[],
  ) => Promise<ShiftRemovalResult | null>;
  /** Vuelve a pedir la semana y los descansos. */
  reload: () => void;
}

export function useShiftMatrix(campaignId: string, weekStart: string): ShiftMatrixState {
  const week = useWeekProgram(campaignId, weekStart);
  const rests = useAsyncResource(
    useCallback(
      (signal: AbortSignal) => listRests(campaignId, weekStart, signal),
      [campaignId, weekStart],
    ),
    [campaignId, weekStart],
    // Una semana sin ningún descanso asignado no es un vacío que haya que mostrar: es una semana en
    // la que nadie descansa, y la matriz se pinta igual.
    { isEmpty: () => false },
  );

  const { state: assignState, submit } = useAsyncAction(assignShift);
  const { state: removeState, submit: submitRemoval } = useAsyncAction(removeShifts);
  // `refresh` sale del hook de la semana ya memorizado: se guarda aparte para que `assign` no
  // dependa del objeto entero, que es nuevo en cada render.
  const refreshWeek = week.refresh;

  const weekData = week.state.data;
  const restsData = rests.state.status === "error" ? null : rests.state.data;
  /**
   * Los descansos **de esta semana**, o `null` si todavía no llegaron.
   *
   * `useAsyncResource` conserva los datos de la clave anterior mientras pide la nueva, y los
   * descansos de otra semana son fechas que no están en ésta: cruzarlos pintaría como huecos los
   * días que en realidad son de descanso. Se comprueba contra el lunes porque la respuesta trae los
   * siete días, también los vacíos; un arreglo vacío se acepta como respuesta buena.
   */
  const weekRests = useMemo(() => {
    if (restsData === null) return null;
    if (restsData.length === 0) return restsData;
    return restsData.some((it) => it.date === weekStart) ? restsData : null;
  }, [restsData, weekStart]);

  const matrix = useMemo(
    () => (weekData === null ? null : buildShiftMatrix(weekData, weekRests ?? [])),
    [weekData, weekRests],
  );

  const assign = useCallback(
    async (agentIds: readonly string[], dates: readonly IsoDate[], template: ShiftTemplate) => {
      const result = await submit(
        buildMatrixAssignmentInput(agentIds, datesForTemplate(template, dates), template),
      );
      // Se relee también si falló: el backend escribe agente por agente, así que un corte a mitad de
      // camino pudo dejar a algunos asignados.
      refreshWeek();
      return result ?? null;
    },
    [submit, refreshWeek],
  );

  const remove = useCallback(
    async (agentIds: readonly string[], dates: readonly IsoDate[]) => {
      const result = await submitRemoval({ agent_ids: [...agentIds], dates: [...dates] });
      refreshWeek();
      return result ?? null;
    },
    [submitRemoval, refreshWeek],
  );

  function reload() {
    refreshWeek();
    rests.refresh();
  }

  return {
    matrix,
    weekState: weekData?.state ?? null,
    // También espera a los descansos la primera vez: con la semana sola, el resaltado y el conteo de
    // huecos arrancarían marcando como "sin turno" a quien descansa, y se corregirían solos un
    // instante después. Una vez que llegaron, un refresco no vuelve a vaciar la tabla.
    isLoading:
      (week.state.status === "loading" && weekData === null) ||
      (weekRests === null && rests.state.status !== "error"),
    isRevalidating: week.isRevalidating,
    error: week.state.status === "error" ? week.state.error : null,
    restsError: rests.state.status === "error" ? rests.state.error : null,
    isSaving: assignState.status === "submitting" || removeState.status === "submitting",
    assignError: assignState.status === "error" ? assignState.error : null,
    removeError: removeState.status === "error" ? removeState.error : null,
    assign,
    remove,
    reload,
  };
}
