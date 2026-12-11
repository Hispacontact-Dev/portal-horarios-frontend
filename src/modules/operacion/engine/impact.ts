// Qué rompe una edición del maestro de agentes en lo que ya está programado (T-016).
//
// Es lógica derivada y pura: recibe la semana que contestó `GET /programacion` y dice si lo que se
// está por quitar aparece ahí. Quién pide esas semanas y cuántas es del hook
// (`hooks/useAgentActivityImpact.ts`); esta capa no toca React ni la red.

import type { IsoDate } from "../types/primitives";
import type { WeekProgram } from "../types/program";

/** Dónde impacta, dentro de una semana, quitarle actividades a un agente. */
export interface WeekActivityImpact {
  weekStart: IsoDate;
  /** Los días de esa semana con al menos una de las actividades quitadas. */
  dates: IsoDate[];
  /** Cuáles de las actividades quitadas aparecen programadas. */
  activityIds: string[];
}

/**
 * Si quitarle `removedActivityIds` al agente deja celdas programadas apuntando a una actividad que
 * ya no va a poder hacer, o `null` si esa semana no tiene nada que avisar.
 *
 * **Solo mira semanas en construcción.** El estado viaja en la misma respuesta (`WeekProgram.state`,
 * que por eso no hace falta pedirle a `GET /semanas`), y una semana publicada es la que el agente
 * ya está viendo: ahí el aviso no tendría nada que ofrecer, porque reacomodar un horario publicado
 * es otra operación (T-084) y no algo que se decida en el formulario del maestro.
 *
 * El agente puede no venir en la respuesta —no tiene turno esa semana— y eso no es un error: es una
 * semana sin impacto.
 */
export function weekActivityImpact(
  program: WeekProgram,
  agentId: string,
  removedActivityIds: readonly string[],
): WeekActivityImpact | null {
  if (program.state !== "draft") return null;
  if (removedActivityIds.length === 0) return null;

  const removed = new Set(removedActivityIds);
  const agent = program.agents.find((it) => it.agent_id === agentId);
  if (agent === undefined) return null;

  const dates: IsoDate[] = [];
  const found = new Set<string>();

  for (const day of agent.days) {
    let touched = false;
    for (const segment of day.segments) {
      if (segment.content.kind !== "activity") continue;
      if (!removed.has(segment.content.activity_id)) continue;
      touched = true;
      found.add(segment.content.activity_id);
    }
    if (touched) dates.push(day.date);
  }

  if (dates.length === 0) return null;

  return { weekStart: program.week_start, dates, activityIds: [...found] };
}
