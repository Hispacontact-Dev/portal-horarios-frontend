// Mock de `/cobertura`. Contrato: `backlog/ANEXO-A-T005-CONTRATO-API.md` §4, donde el endpoint
// queda marcado como **opcional**.
//
// Se CALCULA sobre la programación sembrada, no se inventa. Es lo único que lo hace útil: cuando
// `engine/` haga su propio cálculo en el cliente (que es el de verdad, porque el resumen se
// actualiza al tocar cualquier celda), las dos cuentas tienen que coincidir. Una tabla con números
// inventados haría pasar por bueno un motor que cuenta mal.
//
// Dos reglas del brief §9 que el cálculo respeta:
//   - los estados de ausencia NO entran: no hay filas de break, almuerzo ni descanso;
//   - el total no duplica a un agente que cambió de actividad dentro de la misma hora.

import { overlapsMinutes } from "../../engine/slots";
import { MINUTES_PER_HOUR, hourLabelOf, minutesOf } from "../../engine/time";

import type { Campaign } from "../../types/campaign";
import type { CoverageCountsByHour, CoverageRow, CoverageTable } from "../../types/coverage";
import type { DayProgram } from "../../types/program";
import { mockError, route, type OpsMockRequest, type OpsMockRoute } from "../http";
import { requireUsableCampaign, store } from "../store";

function requireQuery(request: OpsMockRequest, key: string): string {
  const value = request.query.get(key);
  if (value === null) throw mockError(422, `Falta el parámetro obligatorio "${key}"`);
  return value;
}

/**
 * Las horas que forman las columnas.
 *
 * La cobertura es por HORA, no por franja: dos franjas de 30 minutos caen en la misma columna. Se
 * incluye toda hora que se cruce con el rango operativo, así que un rango que termina 20:30 llega
 * hasta la columna de las 20:00.
 */
function hoursOf(campaign: Campaign): number[] {
  const start = minutesOf(campaign.operating_start);
  const end = minutesOf(campaign.operating_end);
  const first = Math.floor(start / MINUTES_PER_HOUR) * MINUTES_PER_HOUR;

  const hours: number[] = [];
  for (let hour = first; hour < end; hour += MINUTES_PER_HOUR) hours.push(hour);
  return hours;
}

/** Las actividades que el agente tiene programadas dentro de esa hora y que suman en la cobertura. */
function coveringActivitiesInHour(day: DayProgram, hour: number, counting: Set<string>): string[] {
  const found = new Set<string>();

  for (const segment of day.segments) {
    const { content } = segment;
    if (content.kind !== "activity" || !counting.has(content.activity_id)) continue;

    // Se cuenta por cruce, no por contención: un tramo que arranca 09:30 cubre parte de las 09:00.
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

function buildTable(request: OpsMockRequest): CoverageTable {
  const campaignId = requireQuery(request, "campaign_id");
  const date = requireQuery(request, "date");

  const { agents, activities, dayPrograms, rests } = store();
  const campaign: Campaign = requireUsableCampaign(campaignId);

  // Solo las que suman: `counts_for_coverage` en `false` (capacitación, reunión) se programa y se
  // ve en la grilla, pero no es una fila del resumen.
  const counting = activities.filter(
    (activity) =>
      activity.campaign_id === campaignId && activity.is_enabled && activity.counts_for_coverage,
  );
  const countingIds = new Set(counting.map((activity) => activity.id));

  const agentIds = new Set(
    agents
      .filter((agent) => agent.campaign_id === campaignId && agent.status === "active")
      .map((agent) => agent.id),
  );
  // Quien descansa ese día no suma, aunque el día conserve sus tramos.
  const resting = new Set(rests.filter((it) => it.date === date).map((it) => it.agent_id));
  const days = dayPrograms.filter(
    (day) => day.date === date && agentIds.has(day.agent_id) && !resting.has(day.agent_id),
  );

  const hours = hoursOf(campaign);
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
      // El total cuenta agentes, no asignaciones: quien cambió de actividad dentro de la hora suma
      // una sola vez (regla del brief §9).
      if (inHour.length > 0) totals[label] = (totals[label] ?? 0) + 1;
    }
  }

  const rows: CoverageRow[] = counting.map((activity) => ({
    activity_id: activity.id,
    activity_name: activity.name,
    counts: counts.get(activity.id) ?? {},
  }));

  return { campaign_id: campaignId, date, hours: hours.map(hourLabelOf), rows, totals };
}

export const COVERAGE_ROUTES: OpsMockRoute[] = [
  route("GET", /^\/cobertura$/, (request) => buildTable(request)),
];
