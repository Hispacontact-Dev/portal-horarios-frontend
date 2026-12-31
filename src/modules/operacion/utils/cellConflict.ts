// Qué celdas de la grilla están en conflicto (T-054): tienen algo puesto que hoy no se podría poner.
//
// Pasa cuando algo cambió después de programar: se movió el turno, se le sacó una actividad al agente
// o se retiró del catálogo. Lógica pura; cómo se marca lo resuelve `theme/cell.ts`.

import type { DayGridCell } from "../engine/program";
import type { IsoDate } from "../types/primitives";
import type { DayProgram } from "../types/program";

export interface CellConflictRules {
  /** Las actividades habilitadas de cada agente. Al que no está no se lo juzga: no se sabe. */
  allowedByAgent: ReadonlyMap<string, ReadonlySet<string>>;
  /** Las actividades y los estados que ya no están en circulación. */
  retiredIds: ReadonlySet<string>;
  /** Los días anteriores no se marcan: ya se trabajaron y no hay nada que corregir. */
  today: IsoDate;
}

/** Por qué esa celda está en conflicto, para leer, o `null` si está bien. */
export function cellConflict(
  day: DayProgram,
  { content, blocked }: DayGridCell,
  { allowedByAgent, retiredIds, today }: CellConflictRules,
): string | null {
  // El descanso va bloqueado y con contenido, pero es su propio estado.
  if (content === null || day.is_rest || day.date < today) return null;
  if (blocked) return "fuera de su turno";
  if (retiredIds.has(content.kind === "activity" ? content.activity_id : content.status_id)) {
    return "retirado del catálogo";
  }
  if (
    content.kind === "activity" &&
    allowedByAgent.get(day.agent_id)?.has(content.activity_id) === false
  ) {
    return "el agente no la tiene habilitada";
  }
  return null;
}
