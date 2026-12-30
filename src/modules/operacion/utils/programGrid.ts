// Las filas de la grilla de programación (T-050): una por agente y día, con sus horas ya contadas.
//
// Lógica pura. Las columnas no se arman acá: son las franjas de la campaña y salen de `buildSlots`.

import { dayScheduledHours, weekScheduledHours } from "../engine/hours";
import type { IsoDate } from "../types/primitives";
import type { DayProgram, WeekProgram } from "../types/program";

export interface ProgramGridRow {
  key: string;
  fullName: string;
  day: DayProgram;
  /** Las horas programadas de ese día. */
  dayHours: number;
  /** El acumulado de la semana del agente: el mismo en todas sus filas. */
  weekHours: number;
}

/**
 * Las filas de un día, o de la semana entera si `date` es `null`.
 *
 * Con la semana entera van **por día y después por agente**, que es el orden de las primeras
 * columnas de la tabla: se lee el lunes completo y después el martes. Un agente sin nada programado
 * también tiene su fila, con las horas en cero: es donde se lo va a programar.
 */
export function programGridRows(week: WeekProgram, date: IsoDate | null): ProgramGridRow[] {
  const agents = week.agents.map((agent) => ({ agent, weekHours: weekScheduledHours(agent) }));
  const dates =
    date !== null
      ? [date]
      : [...new Set(week.agents.flatMap((agent) => agent.days.map((day) => day.date)))].sort();

  return dates.flatMap((current) =>
    agents.flatMap(({ agent, weekHours }): ProgramGridRow[] => {
      const day = agent.days.find((it) => it.date === current);
      if (day === undefined) return [];
      return [
        {
          key: `${agent.agent_id}|${current}`,
          fullName: agent.full_name,
          day,
          dayHours: dayScheduledHours(day),
          weekHours,
        },
      ];
    }),
  );
}
