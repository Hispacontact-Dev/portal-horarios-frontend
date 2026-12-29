"use client";

import { useCallback } from "react";

import type { ClassifiedError } from "@/lib/api/errors";
import { useAsyncAction } from "@/lib/hooks/useAsyncAction";

import { assignRests } from "../api/rests";
import type { IsoDate } from "../types/primitives";

/**
 * Asignar el descanso de un agente en un día (T-043).
 *
 * **Individual es un lote de un agente**, igual que en los turnos: `POST /descansos` recibe
 * `agent_ids`, y la masiva de T-044 es la misma llamada con más ids. Por eso no hay dos wrappers.
 *
 * **El lote es todo o nada**, al revés que el de turnos: el contrato devuelve los descansos pelados,
 * sin lista de saltados, así que un agente inactivo o un estado deshabilitado son un 422 y no
 * escriben nada (Anexo A §4). No hay salteo parcial que interpretar.
 *
 * **No decide si se puede**: las dos reglas del desglose —día sin turno y descanso duplicado— son de
 * `restCellBlock`, que se evalúa sobre la celda antes de ofrecerla. Acá solo se escribe.
 *
 * ```tsx
 * const assignment = useRestAssignment({ onSaved: reloadWeek });
 * await assignment.assign(agentId, date, statusId);
 * ```
 */
export interface UseRestAssignmentOptions {
  /**
   * Se llama cuando el descanso quedó guardado.
   *
   * De acá cuelga que la pantalla quede al día: la matriz se vuelve a leer y la semana de la caché
   * del módulo se invalida, porque el descanso anula la jornada de ese día y eso cambia también lo
   * que muestran la grilla y la matriz de turnos.
   */
  onSaved: () => void;
}

export interface RestAssignmentState {
  /** Hay un guardado en viaje: ninguna celda acepta otro hasta que termine. */
  isSaving: boolean;
  /** El error del último guardado, o `null`. */
  error: ClassifiedError | null;
  /** Asigna el descanso de ese agente-día con ese estado. `true` si quedó guardado. */
  assign: (agentId: string, date: IsoDate, statusId: string) => Promise<boolean>;
}

export function useRestAssignment({ onSaved }: UseRestAssignmentOptions): RestAssignmentState {
  const { state, submit } = useAsyncAction(assignRests);

  const assign = useCallback(
    async (agentId: string, date: IsoDate, statusId: string): Promise<boolean> => {
      const saved = await submit({ agent_ids: [agentId], date, status_id: statusId });
      // `undefined` es el envío que falló o se canceló: el error ya quedó en el estado de la acción.
      if (saved === undefined) return false;

      onSaved();
      return true;
    },
    [submit, onSaved],
  );

  return {
    isSaving: state.status === "submitting",
    error: state.status === "error" ? state.error : null,
    assign,
  };
}
