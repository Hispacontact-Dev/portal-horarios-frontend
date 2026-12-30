// Mover o quitar un descanso ya asignado (T-045): a qué días puede ir y qué cambia al hacerlo.
//
// Lógica pura, sin React y sin red: sale de la matriz y de la semana programada que la pantalla ya
// tiene. La escritura vive en `useRestChange`.
//
// **La cobertura es estimada y del total del día**: cuántos agentes quedan a cada hora con el
// descanso cambiado, contados por el mismo motor que la grilla (`buildCoverageTable`). Se puede
// calcular antes de escribir porque el día de descanso conserva los tramos que tenía programados.

import { buildCoverageTable } from "../engine/coverage";
import { MINUTES_PER_HOUR, minutesOf } from "../engine/time";
import type { Activity } from "../types/activity";
import type { IsoDate, TimeOfDay, TimeRange } from "../types/primitives";
import type { WeekProgram } from "../types/program";
import { restCellBlock, type RestMatrixRow } from "./restMatrix";

/** Un día de la semana al que el descanso podría ir. */
export interface RestDayOption {
  date: IsoDate;
  /** Por qué no se puede, o `null` si se puede. Son las mismas reglas que al asignar. */
  block: string | null;
}

/** Los demás días de la semana del agente, con el motivo de los que no sirven. */
export function restDayOptions(row: RestMatrixRow, from: IsoDate): RestDayOption[] {
  return row.cells
    .filter((cell) => cell.date !== from)
    .map((cell) => ({ date: cell.date, block: restCellBlock(cell) }));
}

/** Cómo le queda la cobertura a un día, en su hora más justa de las que cambian. */
export interface CoverageShift {
  hour: TimeOfDay;
  before: number;
  after: number;
}

export interface RestChangeImpact {
  /** La jornada que pierde el día nuevo, o `null` si se quita el descanso. */
  lostShift: TimeRange | null;
  lostHours: number;
  /** El día que deja de descansar: `null` si su cobertura no cambia. */
  fromCoverage: CoverageShift | null;
  /** El día nuevo: `null` si su cobertura no cambia o si se quita el descanso. */
  toCoverage: CoverageShift | null;
}

/** La semana con el descanso ya cambiado, solo para contar: no es lo que se manda. */
function withRestChanged(
  week: WeekProgram,
  agentId: string,
  from: IsoDate,
  to: IsoDate | null,
): WeekProgram {
  return {
    ...week,
    agents: week.agents.map((agent) =>
      agent.agent_id !== agentId
        ? agent
        : {
            ...agent,
            days: agent.days.map((day) => {
              if (day.date === from) return { ...day, is_rest: false };
              if (day.date === to) return { ...day, is_rest: true };
              return day;
            }),
          },
    ),
  };
}

function coverageShift(
  before: WeekProgram,
  after: WeekProgram,
  date: IsoDate,
  activities: readonly Activity[],
): CoverageShift | null {
  const current = buildCoverageTable(before, date, activities).totals;
  const next = buildCoverageTable(after, date, activities).totals;

  let worst: CoverageShift | null = null;
  for (const [hour, total] of Object.entries(next)) {
    const previous = current[hour] ?? 0;
    if (previous === total) continue;
    if (worst === null || total < worst.after) worst = { hour, before: previous, after: total };
  }
  return worst;
}

/**
 * Qué cambia en turno, horas y cobertura al mover el descanso de `from` a `to`, o al quitarlo si
 * `to` es `null`.
 *
 * La jornada que **recupera** el día que deja de descansar no se puede anticipar: la grilla la manda
 * en `null` mientras el descanso esté puesto. Se ve en la semana al releerla.
 */
export function restChangeImpact(
  week: WeekProgram,
  agentId: string,
  from: IsoDate,
  to: IsoDate | null,
  activities: readonly Activity[],
): RestChangeImpact {
  const changed = withRestChanged(week, agentId, from, to);
  const lostShift =
    week.agents
      .find((agent) => agent.agent_id === agentId)
      ?.days.find((day) => day.date === to)?.shift ?? null;

  return {
    lostShift,
    lostHours:
      lostShift === null
        ? 0
        : (minutesOf(lostShift.end) - minutesOf(lostShift.start)) / MINUTES_PER_HOUR,
    fromCoverage: coverageShift(week, changed, from, activities),
    toCoverage: to === null ? null : coverageShift(week, changed, to, activities),
  };
}
