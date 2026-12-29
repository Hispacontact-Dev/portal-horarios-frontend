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

/** Cuánto de una semana en construcción está programado con una actividad del catálogo. */
export interface WeekActivityUsage {
  weekStart: IsoDate;
  /** Las celdas de esa semana programadas con la actividad. */
  cells: number;
  /**
   * Los agentes de esa semana con al menos una celda.
   *
   * Son ids y no un número porque el mismo agente aparece en varias semanas de la ventana: sumar
   * los conteos por semana lo contaría dos veces, así que el total de la ventana se arma uniendo
   * estos conjuntos. Quien muestra una sola semana usa el largo.
   */
  agentIds: string[];
  /** Los días con al menos una celda, para nombrar dónde mirar. */
  dates: IsoDate[];
}

/**
 * Qué arrastra tocar la configuración de una actividad: cuántas celdas y cuántos agentes la tienen
 * programada en una semana (T-029, puntos 2 y 3 del desglose), o `null` si esa semana no tiene nada
 * que avisar.
 *
 * Es el mismo recorrido que `weekActivityImpact` con el eje dado vuelta: aquella pregunta por un
 * agente y varias actividades —lo que la edición del maestro le quita—, y esta por una actividad y
 * todos los agentes, que es lo que cambia cuando se retira del catálogo o cambia de signo en la
 * cobertura.
 *
 * **Solo mira semanas en construcción**, por el mismo motivo que `weekActivityImpact`: una semana
 * publicada es la que el agente ya está viendo, y reacomodarla es otra operación (T-084).
 *
 * La respuesta puede venir filtrada por actividad (`GET /programacion?activity_id=`), que trae solo
 * los agentes que la usan esa semana pero con sus días completos. Por eso las celdas se cuentan
 * igual acá y no se deducen de la cantidad de agentes: el filtro elige filas, no celdas.
 */
export function weekActivityUsage(
  program: WeekProgram,
  activityId: string,
): WeekActivityUsage | null {
  if (program.state !== "draft") return null;

  let cells = 0;
  const agentIds: string[] = [];
  const dates = new Set<IsoDate>();

  for (const agent of program.agents) {
    let agentUses = false;
    for (const day of agent.days) {
      for (const segment of day.segments) {
        if (segment.content.kind !== "activity") continue;
        if (segment.content.activity_id !== activityId) continue;
        cells += 1;
        agentUses = true;
        dates.add(day.date);
      }
    }
    if (agentUses) agentIds.push(agent.agent_id);
  }

  if (cells === 0) return null;

  // Ordenados: el conjunto los guarda en el orden en que aparecieron, que depende de cómo vinieron
  // los agentes en la respuesta y haría saltar los días entre dos lecturas de lo mismo.
  return { weekStart: program.week_start, cells, agentIds, dates: [...dates].sort() };
}
