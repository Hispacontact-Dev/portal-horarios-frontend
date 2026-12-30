"use client";

import type { ClassifiedError } from "@/lib/api/errors";
import { useAsyncAction } from "@/lib/hooks/useAsyncAction";

import { deleteRest, moveRest } from "../api/rests";
import type { IsoDate } from "../types/primitives";

/**
 * Mover o quitar el descanso de un agente (T-045).
 *
 * **Mover es una sola llamada** y no un alta más una baja: el backend la resuelve en una transacción,
 * conserva el estado con el que estaba registrado y deja un único movimiento en el historial.
 *
 * ```tsx
 * const change = useRestChange(agentId, date);
 * if (await change.apply(newDate)) onSaved();  // `null` lo quita
 * ```
 */
export interface RestChangeState {
  isSaving: boolean;
  /** El error del último intento, o `null`. */
  error: ClassifiedError | null;
  /** Mueve el descanso a ese día, o lo quita si es `null`. `true` si quedó guardado. */
  apply: (newDate: IsoDate | null) => Promise<boolean>;
}

export function useRestChange(agentId: string, date: IsoDate): RestChangeState {
  const { state, submit } = useAsyncAction(async (newDate: IsoDate | null): Promise<true> => {
    if (newDate === null) await deleteRest(agentId, date);
    else await moveRest({ agent_id: agentId, date, new_date: newDate });
    // `submit` devuelve `undefined` cuando falla, y quitar no tiene respuesta que devolver.
    return true;
  });

  return {
    isSaving: state.status === "submitting",
    error: state.status === "error" ? state.error : null,
    apply: async (newDate) => (await submit(newDate)) === true,
  };
}
