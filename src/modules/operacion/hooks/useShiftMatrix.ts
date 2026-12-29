"use client";

import { useCallback, useMemo, useState } from "react";

import type { ClassifiedError } from "@/lib/api/errors";
import { useAsyncAction } from "@/lib/hooks/useAsyncAction";
import { useAsyncResource } from "@/lib/hooks/useAsyncResource";

import { listRests } from "../api/rests";
import { assignShift } from "../api/shifts";
import type { IsoDate } from "../types/primitives";
import type { WeekPublicationState } from "../types/publication";
import type { ShiftTemplate } from "../types/shift";
import { buildMatrixAssignmentInput, buildShiftMatrix, type ShiftMatrix } from "../utils/shiftMatrix";
import { useWeekProgram } from "./useWeekProgram";

/**
 * La matriz semanal de turnos y la corrección de una celda (T-038).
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
 * await matrix.assignCell(agentId, date, template);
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
  /** Hay una corrección de celda en viaje. */
  isAssigning: boolean;
  /** El error de la última corrección, o `null`. */
  assignError: ClassifiedError | null;
  /**
   * El motivo por el que el servidor no escribió la última corrección, o `null`.
   *
   * No es un error de red: el lote contesta 200 y cuenta en `skipped` a quien saltó —el agente
   * inactivo, el día de descanso—. Sin esto, la celda se quedaría igual después de un guardado que
   * la pantalla habría dado por bueno.
   */
  assignSkippedReason: string | null;
  /** Corrige un agente-día con un turno de la biblioteca. `true` si quedó guardado. */
  assignCell: (agentId: string, date: IsoDate, template: ShiftTemplate) => Promise<boolean>;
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
  const [assignSkippedReason, setAssignSkippedReason] = useState<string | null>(null);
  // `refresh` sale del hook de la semana ya memorizado: se guarda aparte para que `assignCell` no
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

  const assignCell = useCallback(
    async (agentId: string, date: IsoDate, template: ShiftTemplate): Promise<boolean> => {
      setAssignSkippedReason(null);
      const result = await submit(buildMatrixAssignmentInput(agentId, date, template));
      // `undefined` es el envío que falló o se canceló: el error ya quedó en el estado de la acción.
      if (result === undefined) return false;

      // El lote de un agente y un día puede volver con el agente saltado —inactivo, o con descanso
      // ese día—, y eso no es una escritura. El 200 no alcanza para darla por guardada (mismo
      // motivo que `shiftAssignmentOutcome` en T-036): se relee la semana y se dice el motivo.
      const skipped = result.skipped.find((it) => it.agent_id === agentId);
      if (skipped !== undefined || !result.assigned_agent_ids.includes(agentId)) {
        setAssignSkippedReason(skipped?.reason ?? "El servidor no asignó el turno de ese día");
        refreshWeek();
        return false;
      }

      refreshWeek();
      return true;
    },
    [submit, refreshWeek],
  );

  function reload() {
    setAssignSkippedReason(null);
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
    isAssigning: assignState.status === "submitting",
    assignError: assignState.status === "error" ? assignState.error : null,
    assignSkippedReason,
    assignCell,
    reload,
  };
}
