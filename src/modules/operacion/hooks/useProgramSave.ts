"use client";

import { useAsyncAction } from "@/lib/hooks/useAsyncAction";

import { saveDayProgram } from "../api/program";
import { dayKey, type WeekDraft } from "../engine/draft";
import { useOpsData } from "../store/OpsDataProvider";
import type { DayProgram, DayProgramSaveInput } from "../types/program";

/**
 * Guardar un agente-día del borrador, y lo que eso invalida.
 *
 * Al guardar bien pasan dos cosas, las dos sin releer la semana:
 *
 *   1. El `DayProgram` que devolvió el servidor **reemplaza ese día** en la entrada cacheada. Viene
 *      con el `updated_at` nuevo, que es lo que el próximo guardado necesita reenviar.
 *   2. Ese día sale del borrador: ya no tiene cambios pendientes.
 *
 * El `expected_updated_at` sale del borrador —la versión sobre la que se editó—, no de lo que haya
 * en la caché ahora. Si otra persona tocó el día en el medio, el backend responde 409 y
 * `saveDayProgram` ya trae el copy: "Este día fue modificado por otra persona. Recargá los datos
 * antes de guardar."
 */
export function useProgramSave(weekKey: string, draft: WeekDraft | null) {
  const { dispatch } = useOpsData();
  const { state, submit } = useAsyncAction<DayProgramSaveInput, DayProgram>(saveDayProgram);

  /** `day` viene de la semana mezclada, así que sus segmentos ya son los del borrador. */
  async function saveDay(day: DayProgram): Promise<void> {
    const key = dayKey(day.agent_id, day.date);
    const expectedUpdatedAt = draft?.baseUpdatedAt[key];
    // El día no está en el borrador: no hay nada que guardar y no se inventa un `expected`.
    if (expectedUpdatedAt === undefined) return;

    const saved = await submit({
      agent_id: day.agent_id,
      date: day.date,
      segments: day.segments,
      expected_updated_at: expectedUpdatedAt,
    });
    if (saved === undefined) return;

    dispatch({ type: "week/patchDay", key: weekKey, day: saved });
    dispatch({ type: "draft/clearDay", key: weekKey, dayKey: key });
  }

  return { state, saveDay };
}
