"use client";

import { useCallback, useRef, useState } from "react";

import { classifyError } from "@/lib/api/errors";

import { saveDayProgram } from "../api/program";
import { dayKey, type WeekDraft } from "../engine/draft";
import { useOpsData } from "../store/OpsDataProvider";
import type { DayProgram } from "../types/program";

/** Los días que no se pudieron guardar, con el motivo del primero. */
export interface ProgramSaveFailure {
  count: number;
  message: string;
}

export interface ProgramSaveState {
  isSaving: boolean;
  /** Cuántos días lleva resueltos el guardado en curso, y de cuántos. */
  done: number;
  total: number;
  failure: ProgramSaveFailure | null;
}

const IDLE: ProgramSaveState = { isSaving: false, done: 0, total: 0, failure: null };

// El contrato guarda de a un agente-día (C-01). De a cuatro a la vez: uno por uno, los cambios de una
// campaña entera tardarían más de medio minuto, y todos juntos saturarían al backend.
const CONCURRENCY = 4;

/**
 * Guardar los días del borrador, y lo que eso invalida.
 *
 * Por cada día que entra pasan dos cosas, las dos sin releer la semana:
 *
 *   1. El `DayProgram` que devolvió el servidor **reemplaza ese día** en la entrada cacheada. Viene
 *      con el `updated_at` nuevo, que es lo que el próximo guardado necesita reenviar.
 *   2. Ese día sale del borrador: ya no tiene cambios pendientes.
 *
 * El que falla **queda en el borrador** y no frena a los demás. El `expected_updated_at` sale del
 * borrador —la versión sobre la que se editó—, no de lo que haya en la caché: si otra persona tocó el
 * día en el medio, el backend responde 409 y ese es el motivo que se muestra.
 */
export function useProgramSave(weekKey: string, draft: WeekDraft | null) {
  const { dispatch } = useOpsData();
  const [state, setState] = useState<ProgramSaveState>(IDLE);
  // Síncrono: un segundo clic antes del próximo render mandaría todo dos veces.
  const savingRef = useRef(false);

  /** Los días vienen de la semana mezclada, así que sus segmentos ya son los del borrador. */
  const saveDays = useCallback(
    async (days: readonly DayProgram[]): Promise<number> => {
      if (savingRef.current || days.length === 0) return 0;
      savingRef.current = true;
      setState({ isSaving: true, done: 0, total: days.length, failure: null });

      const queue = [...days];
      let saved = 0;
      let resolved = 0;
      let failure: ProgramSaveFailure | null = null;

      async function drain() {
        for (let day = queue.shift(); day !== undefined; day = queue.shift()) {
          const key = dayKey(day.agent_id, day.date);
          const expectedUpdatedAt = draft?.baseUpdatedAt[key];
          // El día no está en el borrador: no hay nada que guardar y no se inventa un `expected`.
          if (expectedUpdatedAt !== undefined) {
            try {
              const result = await saveDayProgram({
                agent_id: day.agent_id,
                date: day.date,
                segments: day.segments,
                expected_updated_at: expectedUpdatedAt,
              });
              dispatch({ type: "week/patchDay", key: weekKey, day: result });
              dispatch({ type: "draft/clearDay", key: weekKey, dayKey: key });
              saved += 1;
            } catch (err) {
              const classified = classifyError(err);
              // Sin clasificar es una sesión vencida, que ya se maneja aparte: seguir mandando no
              // tiene sentido.
              if (classified === null) queue.length = 0;
              else {
                failure = {
                  count: (failure?.count ?? 0) + 1,
                  message: failure?.message ?? classified.message,
                };
              }
            }
          }
          resolved += 1;
          setState((prev) => ({ ...prev, done: resolved }));
        }
      }

      await Promise.all(Array.from({ length: CONCURRENCY }, drain));
      savingRef.current = false;
      setState({ ...IDLE, failure });
      return saved;
    },
    [dispatch, draft, weekKey],
  );

  return { state, saveDays };
}
