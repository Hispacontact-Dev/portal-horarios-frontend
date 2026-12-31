// El resumen de horas por agente de la matriz semanal (T-041): cuántas horas le deja la semana a
// cada uno, cuántas tiene contratadas y de cuánto es la diferencia.
//
// Lógica pura: recibe la matriz ya armada y el maestro de la campaña, y devuelve una línea por
// agente. Sin React y sin red.
//
// **Horas de la jornada asignada, no de las actividades programadas.** Son dos números distintos y
// acá se cuenta el primero: la suma de las jornadas de la semana, que es lo que la matriz muestra
// celda por celda y lo único que existe mientras la grilla no esté construida. Las horas de la
// grilla —los tramos de actividad— las cuenta `engine/hours.ts` y las muestran sus dos últimas
// columnas; con turnos asignados y sin actividades programadas, esa cuenta da cero y este
// resumen no.
//
// **No descuenta break ni almuerzo**, porque no tiene de dónde: el turno asignado guarda `start` y
// `end`. La grilla de programación sí los deja afuera (T-065, decidido el 2026-12-31): cuenta las
// actividades programadas, así que sus horas son menos que las de acá.
//
// **Contra lo contratado solo a nivel de semana.** `weekly_contracted_hours` es semanal y no hay
// ninguna referencia diaria en el contrato, así que el día muestra su jornada y no se compara con
// nada: prorratear el contrato entre los días con turno sería comparar contra un número que nadie
// firmó.

import { MINUTES_PER_HOUR, minutesOf } from "../engine/time";
import type { Agent } from "../types/agent";
import { formatHours } from "./shiftAssignmentForm";
import type { ShiftMatrix, ShiftMatrixRow } from "./shiftMatrix";

/**
 * Hasta cuánto se considera que dos cantidades de horas son la misma.
 *
 * Las horas salen de dividir minutos por sesenta, así que una jornada de media hora es `0.5` exacto
 * pero una suma larga puede caer en `39.99999999999999`. Sin esta holgura, esa semana se mostraría
 * como un déficit de cero coma nada contra un contrato de 40.
 */
const HOURS_EPSILON = 0.01;

/** Cómo quedó un agente frente a su contrato. */
export type HoursDifferenceKind = "match" | "excess" | "deficit" | "unknown";

export interface AgentHoursSummary {
  agentId: string;
  /** Las horas de jornada que le deja la semana. */
  scheduledHours: number;
  /**
   * Las horas que tiene contratadas, o `null` si no se sabe.
   *
   * `null` es el agente que está en la matriz pero no en el maestro leído: pasa mientras el maestro
   * viaja y pasaría con un agente dado de baja entre las dos lecturas. No es cero —cero sería un
   * contrato de cero horas— y por eso no se puede calcular ninguna diferencia para él.
   */
  contractedHours: number | null;
  /** Programadas menos contratadas, o `null` si no se sabe el contrato. */
  difference: number | null;
  kind: HoursDifferenceKind;
}

/** Las horas de jornada de una fila: la suma de las celdas que tienen turno. */
export function rowShiftHours(row: ShiftMatrixRow): number {
  const minutes = row.cells.reduce(
    (total, cell) =>
      cell.shift === null ? total : total + (minutesOf(cell.shift.end) - minutesOf(cell.shift.start)),
    0,
  );

  return minutes / MINUTES_PER_HOUR;
}

/** Si la diferencia es exceso, déficit o ninguna de las dos. */
export function hoursDifferenceKind(difference: number | null): HoursDifferenceKind {
  if (difference === null) return "unknown";
  if (Math.abs(difference) < HOURS_EPSILON) return "match";
  return difference > 0 ? "excess" : "deficit";
}

/**
 * Una línea de resumen por fila de la matriz, indexada por agente.
 *
 * Indexada y no en arreglo porque la tabla la consulta fila por fila mientras pinta: con el arreglo
 * sería una búsqueda por cada celda de cada agente.
 *
 * El maestro entra como lista y no como índice ya hecho: viene de `GET /agentes` tal cual, y armar
 * el índice es justo lo que esta función hace una vez por semana en vez de en cada render.
 */
export function buildHoursSummaries(
  matrix: ShiftMatrix,
  agents: readonly Agent[],
): Record<string, AgentHoursSummary> {
  const contracted = new Map(agents.map((agent) => [agent.id, agent.weekly_contracted_hours]));
  const summaries: Record<string, AgentHoursSummary> = {};

  for (const row of matrix.rows) {
    const scheduledHours = rowShiftHours(row);
    const contractedHours = contracted.get(row.agentId) ?? null;
    const difference = contractedHours === null ? null : scheduledHours - contractedHours;

    summaries[row.agentId] = {
      agentId: row.agentId,
      scheduledHours,
      contractedHours,
      difference,
      kind: hoursDifferenceKind(difference),
    };
  }

  return summaries;
}

/**
 * Si esa fila tiene una diferencia que mostrar.
 *
 * El agente sin contrato conocido **no** cuenta como diferencia: no se sabe si la tiene, y meterlo
 * en el filtro de "solo agentes con diferencia" afirmaría algo que no se puede sostener.
 */
export function hasHoursDifference(summary: AgentHoursSummary | undefined): boolean {
  return summary?.kind === "excess" || summary?.kind === "deficit";
}

/**
 * A cuántos agentes de la semana no se les conoce el contrato.
 *
 * Es lo que separa "ninguno se aparta de lo contratado" de "no se sabe de cuántos": sin esta cuenta,
 * una lectura del maestro que falló se leería como una semana en la que todos están al día.
 */
export function countUnknownContracts(summaries: Record<string, AgentHoursSummary>): number {
  return Object.values(summaries).filter((it) => it.kind === "unknown").length;
}

/** Las filas que tienen diferencia, en el mismo orden en que venían. */
export function rowsWithHoursDifference(
  matrix: ShiftMatrix,
  summaries: Record<string, AgentHoursSummary>,
): ShiftMatrixRow[] {
  return matrix.rows.filter((row) => hasHoursDifference(summaries[row.agentId]));
}

/**
 * La diferencia escrita con su signo: "+6.0 h" de más, "−4.0 h" de menos.
 *
 * El decimal va con punto porque lo escribe `formatHours`, que es el mismo formateador que usan la
 * asignación individual y la masiva: cambiarlo acá a coma haría que la misma cifra se lea distinto
 * en dos pantallas del módulo.
 *
 * Con el signo menos tipográfico (−) y no el guion del teclado: es el mismo ancho que el más, así
 * que la columna no baila de un renglón a otro.
 */
export function formatHoursDifference(difference: number): string {
  if (Math.abs(difference) < HOURS_EPSILON) return formatHours(0);
  const sign = difference > 0 ? "+" : "−";
  return `${sign}${formatHours(Math.abs(difference))}`;
}

/** Lo programado en la semana contra el contrato, escrito: "39.0 h de 42.5 h contratadas (−3.5 h)". */
export function contractedHoursLabel(hours: number, contracted: number): string {
  const text = `${formatHours(hours)} de ${formatHours(contracted)} contratadas`;
  const difference = hours - contracted;
  return hoursDifferenceKind(difference) === "match"
    ? text
    : `${text} (${formatHoursDifference(difference)})`;
}
