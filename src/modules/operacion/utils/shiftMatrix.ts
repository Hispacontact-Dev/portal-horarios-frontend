// La matriz semanal de turnos (T-038): agentes en filas, días en columnas, la jornada en cada celda.
//
// Lógica pura: cruza lo que contestaron `GET /programacion` y `GET /descansos` y deja la forma que
// la tabla pinta. Sin React y sin red, igual que el resto de `utils/`.
//
// **Son dos lecturas y no una, y hace falta.** `GET /programacion` manda `shift: null` tanto cuando
// el agente no tiene turno asignado como cuando ese día descansa: el servicio anula la jornada en
// los días de descanso (`get_week_program`, "el descanso anula la jornada"). Con una sola lectura,
// la matriz tendría que resaltar al que descansa como si le faltara el turno, que es justo el hueco
// que esta pantalla viene a encontrar. Por eso los descansos se leen aparte y se cruzan acá.
//
// **De qué plantilla salió la jornada no se sabe.** El contrato manda `{start, end}` y nada más
// (`_day_payload`), aunque la asignación guarde su `template_id`. Por eso la matriz no distingue un
// turno de la biblioteca de uno cargado a mano, y el tercer punto del desglose de T-038 queda a
// medias a propósito: inferirlo comparando horas etiquetaría mal en los dos sentidos —dos plantillas
// pueden ser las dos 07:00–15:00, y una jornada a medida puede coincidir con una plantilla—.

import { weekdayOf } from "@/lib/utils/week";

import { weekDatesOf } from "../engine/week";
import type { IsoDate, TimeRange } from "../types/primitives";
import type { WeekProgram } from "../types/program";
import type { RestsByDay } from "../types/rest";
import type {
  ShiftAssignmentInput,
  ShiftAssignmentResult,
  ShiftRemovalResult,
  ShiftTemplate,
} from "../types/shift";
import { agentsLabel, agree } from "./format";
import { formatWeekdayList } from "./shiftAssignmentForm";

/**
 * Qué hay en un agente-día.
 *
 * `rest` y `none` llegan los dos como `shift: null`, y la diferencia es la que decide si la celda se
 * resalta: al que descansa no le falta nada.
 */
export type ShiftMatrixCellKind = "shift" | "rest" | "none";

export interface ShiftMatrixCell {
  date: IsoDate;
  kind: ShiftMatrixCellKind;
  /** La jornada de ese día, o `null` si descansa o no tiene turno. */
  shift: TimeRange | null;
}

export interface ShiftMatrixRow {
  agentId: string;
  fullName: string;
  /** Una celda por día de la semana, en orden. */
  cells: ShiftMatrixCell[];
  /** Cuántos días de esta fila quedaron sin turno. Los descansos no cuentan. */
  missingDays: number;
}

export interface ShiftMatrix {
  /** Los siete días de la semana, en orden: son las columnas. */
  dates: IsoDate[];
  rows: ShiftMatrixRow[];
  /** Cuántos agentes-día quedaron sin turno en toda la semana. */
  missingDays: number;
  /** A cuántos agentes les falta al menos un día. */
  agentsWithGaps: number;
}

/**
 * La matriz de la semana, con los descansos ya cruzados.
 *
 * Las columnas salen de `week_start` y no de los días que vinieron en cada fila: con el filtro de
 * fecha puesto, `GET /programacion` devuelve un solo día por agente, y una matriz con una columna
 * sería una matriz que miente sobre la semana. Un día que no vino se lee como `none`, que es lo que
 * el backend ya dice de un agente-día sin programación.
 */
export function buildShiftMatrix(
  week: WeekProgram,
  rests: readonly RestsByDay[],
): ShiftMatrix {
  const dates = weekDatesOf(week.week_start);
  // Agente y fecha en una sola clave: es el mismo par con el que el backend identifica el descanso.
  const resting = new Set<string>();
  for (const day of rests) {
    for (const agentId of day.agent_ids) resting.add(`${agentId}|${day.date}`);
  }

  let missingDays = 0;
  let agentsWithGaps = 0;

  const rows = week.agents.map((agent) => {
    const byDate = new Map(agent.days.map((day) => [day.date, day]));
    let rowMissing = 0;

    const cells = dates.map((date): ShiftMatrixCell => {
      if (resting.has(`${agent.agent_id}|${date}`)) {
        return { date, kind: "rest", shift: null };
      }

      const shift = byDate.get(date)?.shift ?? null;
      if (shift === null) {
        rowMissing += 1;
        return { date, kind: "none", shift: null };
      }

      return { date, kind: "shift", shift };
    });

    missingDays += rowMissing;
    if (rowMissing > 0) agentsWithGaps += 1;

    return {
      agentId: agent.agent_id,
      fullName: agent.full_name,
      cells,
      missingDays: rowMissing,
    };
  });

  return { dates, rows, missingDays, agentsWithGaps };
}

/** Qué agentes se están viendo en la matriz. */
export type ShiftView = "all" | "missing" | "hours" | "outside";

/**
 * Los días marcados que ese turno programa.
 *
 * Marcar la semana entera y tocar "Mañana (lunes a viernes)" no tiene que poner turno el domingo. Pero
 * si el turno no programa **ninguno** de los marcados, se respetan los marcados: ahí la persona eligió
 * ese día a propósito, y el backend lo acepta.
 */
export function datesForTemplate(
  template: ShiftTemplate,
  dates: readonly IsoDate[],
): readonly IsoDate[] {
  const covered = dates.filter((date) => template.weekdays.includes(weekdayOf(date)));
  return covered.length === 0 ? dates : covered;
}

/**
 * El cuerpo que asigna un turno a varios agentes en unos días de la semana.
 *
 * Es una sola llamada para todo el rectángulo: el endpoint busca los `weekdays` dentro del rango, y
 * dentro de una semana cada día de la semana es una sola fecha.
 *
 * `template_id` siempre viaja: la matriz solo ofrece turnos de la biblioteca, así que la asignación
 * queda trazada y la cuenta `agents_using` la ve.
 */
export function buildMatrixAssignmentInput(
  agentIds: readonly string[],
  dates: readonly IsoDate[],
  template: ShiftTemplate,
): ShiftAssignmentInput {
  const sorted = [...dates].sort();
  return {
    agent_ids: [...agentIds],
    template_id: template.id,
    start: template.start,
    end: template.end,
    weekdays: sorted.map((date) => weekdayOf(date)),
    start_date: sorted[0]!,
    end_date: sorted[sorted.length - 1]!,
  };
}

/** Cómo salió la asignación, en una línea: a cuántos alcanzó y qué quedó igual. */
export function matrixAssignmentLabel(
  template: ShiftTemplate,
  chosen: readonly IsoDate[],
  result: ShiftAssignmentResult,
): string {
  const resting = result.skipped.filter((it) => it.skipped_date !== null).length;
  const rejected = result.skipped.filter((it) => it.skipped_date === null);
  const applied = datesForTemplate(template, chosen);
  // El backend da por asignado también a quien descansaba todos los días pedidos, y a ese no le
  // escribió ninguno: contarlo diría que quedó con un turno que no tiene.
  const assigned = result.assigned_agent_ids.filter(
    (agentId) =>
      result.skipped.filter((it) => it.agent_id === agentId && it.skipped_date !== null).length <
      applied.length,
  ).length;
  const uncovered = chosen.filter((date) => !applied.includes(date)).map((date) => weekdayOf(date));

  return [
    assigned === 0
      ? `${template.name} no se asignó a nadie`
      : `${template.name} para ${agentsLabel(assigned)}`,
    resting > 0 && `${resting} ${agree(resting, "día de descanso quedó igual", "días de descanso quedaron igual")}`,
    uncovered.length > 0 && `no se programa ${formatWeekdayList(uncovered)}`,
    rejected.length > 0 && `${agentsLabel(rejected.length)} sin asignar: ${rejected[0]!.reason}`,
  ]
    .filter((it) => it !== false)
    .join(" · ");
}

/** Cómo salió quitar turnos, en una línea. Lo que quedó programado se dice: nadie lo va a cubrir. */
export function matrixRemovalLabel(result: ShiftRemovalResult): string {
  const { removed_days: removed, programmed_days: programmed } = result;
  const resting = result.skipped.filter((it) => it.skipped_date !== null).length;
  const rejected = result.skipped.filter((it) => it.skipped_date === null);

  return [
    removed === 0
      ? "No había turnos que quitar"
      : `${removed} ${agree(removed, "turno quitado", "turnos quitados")}`,
    programmed > 0 &&
      `${programmed} ${agree(programmed, "día conserva", "días conservan")} actividades en Programación`,
    resting > 0 &&
      `${resting} ${agree(resting, "día de descanso quedó igual", "días de descanso quedaron igual")}`,
    rejected.length > 0 && `${agentsLabel(rejected.length)} sin cambios: ${rejected[0]!.reason}`,
  ]
    .filter((it) => it !== false)
    .join(" · ");
}
