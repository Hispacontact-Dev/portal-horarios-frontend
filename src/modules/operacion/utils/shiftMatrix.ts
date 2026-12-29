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
import type { ShiftAssignmentInput, ShiftTemplate } from "../types/shift";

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

/**
 * La misma matriz con otras filas, y sus conteos rehechos sobre esas filas.
 *
 * Es lo que usa el filtro de T-041: recortar las filas sin recalcular dejaría la cabecera contando
 * huecos de agentes que no están en pantalla, que es lo mismo que mentir con un número.
 */
export function matrixWithRows(
  matrix: ShiftMatrix,
  rows: readonly ShiftMatrixRow[],
): ShiftMatrix {
  return {
    dates: matrix.dates,
    rows: [...rows],
    missingDays: rows.reduce((total, row) => total + row.missingDays, 0),
    agentsWithGaps: rows.filter((row) => row.missingDays > 0).length,
  };
}

/**
 * El cuerpo que corrige un solo agente-día.
 *
 * Es la misma llamada de la asignación individual y la masiva, con el rango reducido a un día: el
 * endpoint busca los `weekdays` dentro del rango, así que un día suelto es ese día como inicio y
 * como fin, y su propio día de la semana como único `weekdays`. Sin eso —mandando los `weekdays` de
 * la plantilla— la corrección de un martes alcanzaría también al resto de los días del turno.
 *
 * `template_id` siempre viaja: la celda solo ofrece turnos de la biblioteca, así que la corrección
 * queda trazada y la cuenta `agents_using` de la biblioteca la ve.
 */
export function buildMatrixAssignmentInput(
  agentId: string,
  date: IsoDate,
  template: ShiftTemplate,
): ShiftAssignmentInput {
  return {
    agent_ids: [agentId],
    template_id: template.id,
    start: template.start,
    end: template.end,
    weekdays: [weekdayOf(date)],
    start_date: date,
    end_date: date,
  };
}

/**
 * Si ese turno programa el día que se está corrigiendo.
 *
 * La plantilla trae sus días (`weekdays`) y la celda es un día concreto: ofrecer "Mañana (lun a
 * vie)" en un domingo sería ofrecer algo que el backend acepta pero que contradice para qué se
 * configuró el turno. No lo bloquea el servidor —`assign_shift` mira el rango, no los días de la
 * plantilla—, así que la decisión de mostrarlo o no es de la pantalla.
 */
export function templateCoversDate(template: ShiftTemplate, date: IsoDate): boolean {
  return template.weekdays.includes(weekdayOf(date));
}
