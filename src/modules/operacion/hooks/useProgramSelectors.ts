"use client";

import { useMemo } from "react";

import { buildCoverageTable, dayScheduledHours, weekScheduledHours } from "../engine";
import type { Activity } from "../types/activity";
import type { CoverageTable } from "../types/coverage";
import type { WeekProgram } from "../types/program";

export interface ProgramSelectors {
  /** Horas programadas del día elegido, por agente. */
  hoursByAgent: Record<string, number>;
  /** Acumulado de la semana, por agente. */
  weeklyByAgent: Record<string, number>;
  /** La cobertura del día elegido, calculada en el cliente. */
  coverage: CoverageTable | null;
}

const EMPTY: ProgramSelectors = { hoursByAgent: {}, weeklyByAgent: {}, coverage: null };

/**
 * Los derivados de la semana, memoizados.
 *
 * Memoizados porque son el costo real de la pantalla: la grilla son agentes por franjas por días
 * (24 agentes son ~4.500 celdas; 200 agentes, ~37.000), y sin `useMemo` cada render volvería a
 * recorrer todos los segmentos. La dependencia es la identidad de `week`, que solo cambia cuando la
 * caché resuelve una lectura nueva — nunca por un render.
 *
 * Nada de esto se guarda: todo sale de los segmentos cada vez que cambian.
 */
export function useProgramSelectors(
  week: WeekProgram | null,
  activities: readonly Activity[],
  date: string | null,
): ProgramSelectors {
  return useMemo(() => {
    if (week === null) return EMPTY;

    const hoursByAgent: Record<string, number> = {};
    const weeklyByAgent: Record<string, number> = {};

    for (const agent of week.agents) {
      const day = date === null ? undefined : agent.days.find((it) => it.date === date);
      hoursByAgent[agent.agent_id] = day === undefined ? 0 : dayScheduledHours(day);
      weeklyByAgent[agent.agent_id] = weekScheduledHours(agent);
    }

    return {
      hoursByAgent,
      weeklyByAgent,
      coverage: date === null ? null : buildCoverageTable(week, date, activities),
    };
  }, [week, activities, date]);
}
