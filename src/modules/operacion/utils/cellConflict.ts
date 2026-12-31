// Qué celdas de la grilla están en conflicto (T-054): tienen algo puesto que hoy no se podría poner.
//
// Pasa cuando algo cambió después de programar: se movió el turno, se le sacó una actividad al agente
// o se retiró del catálogo. Lógica pura; cómo se marca lo resuelve `theme/cell.ts`.

import type { DayGridCell } from "../engine/program";
import type { IsoDate } from "../types/primitives";
import type { DayProgram, ProgramCellContent } from "../types/program";

export interface ContentRules {
  /** Las actividades habilitadas de cada agente. Al que no está no se lo juzga: no se sabe. */
  allowedByAgent: ReadonlyMap<string, ReadonlySet<string>>;
  /** Las actividades y los estados que ya no están en circulación. */
  retiredIds: ReadonlySet<string>;
}

export interface CellConflictRules extends ContentRules {
  /** Los días anteriores no se marcan: ya se trabajaron y no hay nada que corregir. */
  today: IsoDate;
}

/** Por qué ese agente no puede tener eso programado, o `null` si puede. Es lo que valida el backend. */
export function invalidContent(
  agentId: string,
  content: ProgramCellContent,
  { allowedByAgent, retiredIds }: ContentRules,
): string | null {
  if (retiredIds.has(content.kind === "activity" ? content.activity_id : content.status_id)) {
    return "retirado del catálogo";
  }
  if (
    content.kind === "activity" &&
    allowedByAgent.get(agentId)?.has(content.activity_id) === false
  ) {
    return "el agente no la tiene habilitada";
  }
  return null;
}

/** Por qué esa celda está en conflicto, para leer, o `null` si está bien. */
export function cellConflict(
  day: DayProgram,
  { content, blocked }: DayGridCell,
  rules: CellConflictRules,
  /** El día tiene cambios sin guardar: se marca aunque ya haya pasado, porque no se va a poder guardar. */
  isEdited: boolean,
): string | null {
  // El descanso va bloqueado y con contenido, pero es su propio estado.
  if (content === null || day.is_rest || (day.date < rules.today && !isEdited)) {
    return null;
  }
  return blocked ? "fuera de su turno" : invalidContent(day.agent_id, content, rules);
}
