// El borrador de la grilla: los cambios que todavía no se guardaron.
//
// Es lógica pura y vive acá, no en `store/`, porque el store se apoya en estas definiciones y no al
// revés: `engine/` es la hoja de la que todos cuelgan.
//
// La unidad del borrador es el **agente-día completo**, la misma que la escritura
// (`PUT /programacion/guardar`, C-01). No es por celda a propósito: un borrador con una granularidad
// distinta a la del guardado obligaría a recomponer el día al enviarlo, y ahí es donde se pierden
// tramos.

import type { ProgramSegment, WeekProgram } from "../types/program";

/** La clave de un agente-día: `"a1:2026-12-01"`. Es la misma que usa el historial del backend. */
export function dayKey(agentId: string, date: string): string {
  return `${agentId}:${date}`;
}

export interface WeekDraft {
  /** Los segmentos tocados y sin guardar, por agente-día. Un día que no está acá no fue tocado. */
  days: Record<string, ProgramSegment[]>;
  /**
   * El `updated_at` que entregó la lectura cuando ese día se tocó por primera vez.
   *
   * Se guarda al empezar a editar y no se vuelve a escribir: es lo que viaja como
   * `expected_updated_at` al guardar (Anexo A §5), así que tiene que ser la versión sobre la que la
   * persona editó. Si se refrescara con cada revalidación, el guardado pisaría sin darse cuenta el
   * cambio de otra persona, que es justo lo que el 409 existe para evitar.
   */
  baseUpdatedAt: Record<string, string | null>;
}

export const EMPTY_DRAFT: WeekDraft = { days: {}, baseUpdatedAt: {} };

/** Los agente-día con cambios sin guardar. */
export function draftDayKeys(draft: WeekDraft | null): string[] {
  return draft === null ? [] : Object.keys(draft.days);
}

/**
 * La semana con el borrador puesto encima: lo que la pantalla tiene que mostrar y de lo que salen
 * los derivados (horas, acumulado y cobertura reflejan lo que se está editando, no lo guardado).
 *
 * Sin borrador devuelve **la misma referencia**, no una copia: los selectores memoizan por identidad
 * de `week`, y una copia nueva en cada render les haría recalcular toda la semana para nada.
 */
export function applyDraft(week: WeekProgram, draft: WeekDraft | null): WeekProgram {
  if (draft === null || Object.keys(draft.days).length === 0) return week;

  return {
    ...week,
    agents: week.agents.map((agent) => ({
      ...agent,
      days: agent.days.map((day) => {
        const segments = draft.days[dayKey(agent.agent_id, day.date)];
        return segments === undefined ? day : { ...day, segments };
      }),
    })),
  };
}
