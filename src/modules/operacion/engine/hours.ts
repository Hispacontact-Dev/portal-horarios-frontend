// Las dos columnas finales de la grilla (brief §8): "Horas del día" y "Acumulado semanal".
//
// Son DERIVADAS y no se almacenan: salen de los segmentos, que son la única fuente. Guardar el
// total al lado de los tramos que lo producen son dos fuentes de verdad que terminan
// contradiciéndose (README del módulo, "Lo que NO se almacena").

import { isActivityCell } from "../types/guards";
import type { AgentWeekProgram, DayProgram } from "../types/program";
import { MINUTES_PER_HOUR, minutesOf } from "./time";

/**
 * Horas programadas de un día.
 *
 * Cuenta los tramos de **actividad** y deja afuera los de ausencia: break, almuerzo, descanso,
 * vacaciones o permiso aparecen en la programación individual pero no son jornada (brief §9). Que el
 * break y el almuerzo no cuenten está decidido (T-065, 2026-12-31).
 *
 * Suma todas las actividades, también las que no cuentan en la cobertura (`counts_for_coverage` en
 * `false`, como una capacitación o una reunión): son tiempo trabajado igual. La cobertura es otra
 * pregunta —cuántos agentes atienden a cada hora— y la responde `coverage.ts`.
 *
 * Un día de descanso son cero horas aunque conserve los tramos que tenía: el descanso no los borra.
 */
export function dayScheduledHours(day: DayProgram): number {
  if (day.is_rest) return 0;

  const minutes = day.segments.reduce(
    (total, segment) =>
      isActivityCell(segment.content)
        ? total + (minutesOf(segment.end) - minutesOf(segment.start))
        : total,
    0,
  );

  return minutes / MINUTES_PER_HOUR;
}

/** El acumulado de la semana de un agente: la suma de sus días. */
export function weekScheduledHours(agent: AgentWeekProgram): number {
  return agent.days.reduce((total, day) => total + dayScheduledHours(day), 0);
}
