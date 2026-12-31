"use client";

import { useCallback, useMemo } from "react";

import { applyDraft, dayKey, draftDayKeys, type WeekDraft } from "../engine/draft";
import { useOpsData } from "../store/OpsDataProvider";
import type { DayProgram, ProgramSegment, WeekProgram } from "../types/program";

/** Los tramos con los que queda un día. */
export interface DayEdit {
  day: DayProgram;
  segments: ProgramSegment[];
}

export interface UseProgramDraftResult {
  /** La semana con el borrador puesto encima: lo que hay que mostrar y de lo que salen los derivados. */
  week: WeekProgram | null;
  draft: WeekDraft | null;
  /** Los agente-día tocados y sin guardar, para marcarlos en pantalla. */
  dirtyDayKeys: Set<string>;
  /** Pone esos tramos en esos días, en un solo cambio. */
  setDays: (edits: readonly DayEdit[]) => void;
  clearDay: (day: DayProgram) => void;
  discardWeek: () => void;
}

/**
 * El borrador de una semana: los cambios sin guardar de esa clave, y la semana ya mezclada.
 *
 * Un borrador por clave de semana, en memoria. Cambiar de semana y volver devuelve los cambios
 * donde estaban, y el borrador de una semana no puede aparecer en otra porque la clave es distinta.
 * Se pierde al recargar la página a propósito: lo único que este frontend persiste por su cuenta es
 * la sesión (`AGENTS.md`), así que no hay `localStorage` de por medio.
 *
 * Una revalidación **no** lo toca: trae datos nuevos del servidor y el borrador sigue encima.
 */
export function useProgramDraft(weekKey: string, week: WeekProgram | null): UseProgramDraftResult {
  const { state, dispatch } = useOpsData();
  const draft = state.drafts[weekKey] ?? null;

  const merged = useMemo(() => (week === null ? null : applyDraft(week, draft)), [week, draft]);
  const dirtyDayKeys = useMemo(() => new Set(draftDayKeys(draft)), [draft]);

  // El día llega entero porque trae las tres cosas que hacen falta: de quién es, de cuándo, y sobre
  // qué versión se está editando (`updated_at` → `expected_updated_at` al guardar).
  const setDays = useCallback(
    (edits: readonly DayEdit[]) => {
      if (edits.length === 0) return;
      dispatch({
        type: "draft/setDays",
        key: weekKey,
        days: edits.map(({ day, segments }) => ({
          dayKey: dayKey(day.agent_id, day.date),
          segments,
          baseUpdatedAt: day.updated_at,
        })),
      });
    },
    [dispatch, weekKey],
  );

  const clearDay = useCallback(
    (day: DayProgram) => {
      dispatch({ type: "draft/clearDay", key: weekKey, dayKey: dayKey(day.agent_id, day.date) });
    },
    [dispatch, weekKey],
  );

  const discardWeek = useCallback(() => {
    dispatch({ type: "draft/discardWeek", key: weekKey });
  }, [dispatch, weekKey]);

  return { week: merged, draft, dirtyDayKeys, setDays, clearDay, discardWeek };
}
