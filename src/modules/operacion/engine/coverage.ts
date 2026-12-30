// Resumen de cobertura por hora (brief §9), calculado en el cliente.
//
// El cálculo de verdad es éste y no `GET /cobertura`: el brief pide que el resumen se actualice al
// modificar cualquier celda, y esperar un viaje al servidor por celda no es usable. El endpoint
// queda como contraste —las dos cuentas tienen que coincidir— y es lo que la vista muestra lado a
// lado.
//
// Las cuatro reglas que el cálculo respeta:
//   1. Solo actividades habilitadas con `counts_for_coverage`: las ausencias nunca suman.
//   2. Se cuenta por CRUCE, no por contención: un tramo que arranca 09:30 cubre parte de las 09:00.
//   3. El total cuenta AGENTES, no asignaciones: quien cambió de actividad dentro de la hora suma
//      una sola vez.
//   4. Quien descansa ese día no suma, aunque el día conserve la programación que tenía.

import type { Activity } from "../types/activity";
import type { CoverageCountsByHour, CoverageRow, CoverageTable } from "../types/coverage";
import type { IsoDate } from "../types/primitives";
import type { DayProgram, WeekProgram } from "../types/program";
import { isActivityCell } from "../types/guards";
import { overlapsMinutes } from "./slots";
import { MINUTES_PER_HOUR, hourLabelOf, minutesOf } from "./time";

/**
 * Las horas que forman las columnas.
 *
 * Se incluye toda hora que se cruce con el rango operativo, así que un cierre a las 20:30 llega
 * hasta la columna de las 20:00.
 */
function operatingHours(week: WeekProgram): number[] {
  const start = minutesOf(week.operating_start);
  const end = minutesOf(week.operating_end);
  const first = Math.floor(start / MINUTES_PER_HOUR) * MINUTES_PER_HOUR;

  const hours: number[] = [];
  for (let hour = first; hour < end; hour += MINUTES_PER_HOUR) hours.push(hour);
  return hours;
}

/** Las actividades que el agente tiene programadas en esa hora y que suman en la cobertura. */
function coveringActivitiesInHour(day: DayProgram, hour: number, counting: Set<string>): string[] {
  const found = new Set<string>();

  for (const segment of day.segments) {
    const { content } = segment;
    if (!isActivityCell(content) || !counting.has(content.activity_id)) continue;

    const covers = overlapsMinutes(
      minutesOf(segment.start),
      minutesOf(segment.end),
      hour,
      hour + MINUTES_PER_HOUR,
    );
    if (covers) found.add(content.activity_id);
  }

  return [...found];
}

/**
 * La tabla de cobertura de un día, a partir de la semana ya cargada.
 *
 * `week.agents` ya viene recortado a los agentes activos de la campaña (así lo entrega
 * `GET /programacion`), así que acá no se vuelve a filtrar por estado: hacerlo asumiría que la
 * respuesta trae agentes que no corresponden.
 */
export function buildCoverageTable(
  week: WeekProgram,
  date: IsoDate,
  activities: readonly Activity[],
): CoverageTable {
  const counting = activities.filter(
    (activity) =>
      activity.campaign_id === week.campaign_id &&
      activity.is_enabled &&
      activity.counts_for_coverage,
  );
  const countingIds = new Set(counting.map((activity) => activity.id));

  const days = week.agents
    .map((agent) => agent.days.find((day) => day.date === date))
    .filter((day): day is DayProgram => day !== undefined && !day.is_rest);

  const hours = operatingHours(week);
  const counts = new Map<string, CoverageCountsByHour>(
    counting.map((activity) => [activity.id, {}]),
  );
  const totals: CoverageCountsByHour = {};

  for (const hour of hours) {
    const label = hourLabelOf(hour);
    totals[label] = 0;
    for (const activity of counting) {
      const row = counts.get(activity.id);
      if (row !== undefined) row[label] = 0;
    }

    for (const day of days) {
      const inHour = coveringActivitiesInHour(day, hour, countingIds);
      for (const activityId of inHour) {
        const row = counts.get(activityId);
        if (row !== undefined) row[label] = (row[label] ?? 0) + 1;
      }
      if (inHour.length > 0) totals[label] = (totals[label] ?? 0) + 1;
    }
  }

  const rows: CoverageRow[] = counting.map((activity) => ({
    activity_id: activity.id,
    activity_name: activity.name,
    counts: counts.get(activity.id) ?? {},
  }));

  return {
    campaign_id: week.campaign_id,
    date,
    hours: hours.map(hourLabelOf),
    rows,
    totals,
  };
}
