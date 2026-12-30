// La matriz semanal de descansos (T-042): agentes en filas, días en columnas, el descanso resaltado.
//
// Lógica pura: cruza el maestro de agentes de la campaña con lo que contestó `GET /descansos` y deja
// la forma que la tabla pinta, con sus conteos ya hechos. Sin React y sin red, igual que el resto de
// `utils/`.
//
// **Una sola lectura, al revés que la matriz de turnos.** Allá hacían falta dos porque la
// programación manda `shift: null` tanto para el día sin turno como para el de descanso, y la
// diferencia había que reconstruirla. Acá el dato es el descanso mismo: quién descansa cada día es
// exactamente lo que la respuesta dice.
//
// **Los nombres salen del maestro, no de la respuesta.** `GET /descansos` viaja con ids y no con
// nombres a propósito (ver `types/rest.ts`), así que las filas son los agentes de la campaña y el
// descanso se cruza contra ellas.
//
// **Con qué estado quedó registrado el descanso no se sabe.** El descanso es un estado de
// programación y lleva su `status_id`, pero la consulta semanal devuelve `{date, agent_ids}` y nada
// más. Por eso la celda dice que descansa y no si es el descanso semanal, unas vacaciones o una
// incapacidad: distinguirlos pide un dato que esta consulta no trae, y deducirlo sería inventarlo.

import { weekdayOf } from "@/lib/utils/week";

import { weekDatesOf } from "../engine/week";
import type { Agent } from "../types/agent";
import type { IsoDate } from "../types/primitives";
import type { WeekProgram } from "../types/program";
import type { RestsByDay } from "../types/rest";
import { formatOpsDate } from "./format";

// Los días de la semana abreviados, que es lo que entra en siete columnas. Mismo criterio que la
// matriz de turnos y que la cabecera de la grilla.
const SHORT_WEEKDAY: Record<string, string> = {
  monday: "Lun",
  tuesday: "Mar",
  wednesday: "Mié",
  thursday: "Jue",
  friday: "Vie",
  saturday: "Sáb",
  sunday: "Dom",
};

/** El día como lo lee la cabecera de una columna: "Lun 22/12". El año queda afuera: la semana entera es del mismo. */
export function restColumnLabel(date: IsoDate): string {
  return `${SHORT_WEEKDAY[weekdayOf(date)]} ${formatOpsDate(date).slice(0, 5)}`;
}

export interface RestMatrixCell {
  date: IsoDate;
  /** Ese agente descansa ese día. */
  resting: boolean;
  /**
   * Ese día tiene jornada asignada, o `null` si todavía no se sabe.
   *
   * `null` es la programación que no llegó —viaja, o falló—: no es lo mismo que "no tiene turno", y
   * la diferencia decide si la celda se puede ofrecer para asignar (ver `restCellBlock`).
   */
  hasShift: boolean | null;
}

export interface RestMatrixRow {
  agentId: string;
  fullName: string;
  /** Una celda por día de la semana, en orden. */
  cells: RestMatrixCell[];
  /** Cuántos descansos le tocaron en la semana. */
  restCount: number;
}

export interface RestMatrix {
  /** Los siete días de la semana, en orden: son las columnas. */
  dates: IsoDate[];
  rows: RestMatrixRow[];
  /** Cuántos agentes de la tabla descansan cada día, en el mismo orden que `dates`. */
  countByDate: number[];
  /** Los descansos de la semana, sumando los siete días. */
  total: number;
  /** A cuántos agentes de la tabla no se les asignó ningún descanso. */
  agentsWithoutRest: number;
  /**
   * Descansos asignados a agentes que no están en la tabla.
   *
   * Pasa con alguien dado de baja después de que le asignaran el descanso: sigue en la respuesta de
   * la semana pero ya no está en el maestro de activos. Se cuentan aparte en vez de descartarlos
   * para que el conteo de la columna no esconda a nadie: el pie dice de cuántos agentes habla.
   */
  unknownAgentRests: number;
  /** Los mismos, día por día y en el orden de `dates`. */
  unknownByDate: number[];
}

/** Los que descansan un día (T-046). */
export interface RestingOnDate {
  /** Las filas de la matriz que descansan ese día, por nombre. */
  rows: RestMatrixRow[];
  /** Cuántos más descansan ese día sin estar en la tabla. */
  unknownAgents: number;
}

/** La columna de un día, leída como lista. Un día de otra semana no tiene a nadie. */
export function restingOnDate(matrix: RestMatrix, date: IsoDate): RestingOnDate {
  const index = matrix.dates.indexOf(date);
  return {
    rows: matrix.rows.filter((row) => row.cells[index]?.resting === true),
    unknownAgents: matrix.unknownByDate[index] ?? 0,
  };
}

/**
 * Por qué esa celda no admite un descanso, o `null` si lo admite (T-043).
 *
 * Son las dos reglas que pide el desglose y **ninguna de las dos la impone el backend**:
 * `assign_rests` acepta cualquier agente activo con un estado habilitado, y volver a asignar el
 * mismo agente-día reemplaza el estado en vez de rechazarlo. Así que lo que evita el duplicado y el
 * día sin jornada es esto.
 *
 * El orden importa: el descanso ya asignado se dice primero porque ese día **también** llega sin
 * jornada —el descanso la anula—, y contestar "no tiene turno" sobre alguien que ya descansa sería
 * dar la consecuencia en lugar del motivo.
 *
 * Lo que no se puede juzgar tampoco se ofrece: sin la programación no se sabe si el día tiene
 * jornada, y ofrecer la celda igual sería saltarse la regla en vez de aplicarla.
 */
export function restCellBlock(cell: RestMatrixCell): string | null {
  if (cell.resting) return "Ya tiene un descanso asignado ese día.";
  if (cell.hasShift === null) return "Todavía no se sabe si tiene turno ese día.";
  if (!cell.hasShift) return "No tiene turno asignado ese día.";
  return null;
}

/**
 * La matriz de la semana con sus conteos.
 *
 * Las columnas salen de `weekStart` y no de las fechas que vinieron en la respuesta: el backend
 * manda los siete días, también los vacíos, pero depender de eso haría que una respuesta recortada
 * dibujara una semana más corta en vez de una semana con días sin descanso.
 *
 * Las filas van por nombre y no en el orden en que llegó el maestro: la matriz se recorre buscando a
 * alguien, y `GET /agentes` no promete ningún orden.
 */
export function buildRestMatrix(
  weekStart: IsoDate,
  agents: readonly Agent[],
  rests: readonly RestsByDay[],
  program: WeekProgram | null = null,
): RestMatrix {
  const dates = weekDatesOf(weekStart);
  // Agente y fecha en una sola clave: es el mismo par con el que el backend identifica el descanso.
  const resting = new Set<string>();
  // Solo los días de esta semana: una respuesta con fechas de otra no tiene columna donde caer, y
  // contarla igual inflaría el total de la semana que se está mirando.
  const weekDates = new Set(dates);
  for (const day of rests) {
    if (!weekDates.has(day.date)) continue;
    for (const agentId of day.agent_ids) resting.add(`${agentId}|${day.date}`);
  }

  /**
   * Los agente-días con jornada asignada, o `null` si la programación no llegó.
   *
   * **Un día de descanso llega sin jornada**: el servicio la anula en los días de descanso, así que
   * de `GET /programacion` solo no se puede distinguir "no tiene turno" de "descansa". Por eso la
   * celda guarda los dos datos por separado y la regla los cruza.
   */
  const shifted =
    program === null
      ? null
      : new Set(
          program.agents.flatMap((agent) =>
            agent.days
              .filter((day) => day.shift !== null)
              .map((day) => `${agent.agent_id}|${day.date}`),
          ),
        );

  const rows = [...agents]
    .sort((a, b) => a.full_name.localeCompare(b.full_name, "es"))
    .map((agent): RestMatrixRow => {
      const cells = dates.map((date): RestMatrixCell => {
        const key = `${agent.id}|${date}`;
        return {
          date,
          resting: resting.has(key),
          hasShift: shifted === null ? null : shifted.has(key),
        };
      });

      return {
        agentId: agent.id,
        fullName: agent.full_name,
        cells,
        restCount: cells.filter((cell) => cell.resting).length,
      };
    });

  const countByDate = dates.map(
    (date) => rows.filter((row) => resting.has(`${row.agentId}|${date}`)).length,
  );

  const listed = new Set(agents.map((agent) => agent.id));
  const unknownByDate = dates.map((date) =>
    rests
      .filter((day) => day.date === date)
      .reduce((sum, day) => sum + day.agent_ids.filter((id) => !listed.has(id)).length, 0),
  );

  return {
    dates,
    rows,
    countByDate,
    total: countByDate.reduce((sum, count) => sum + count, 0),
    agentsWithoutRest: rows.filter((row) => row.restCount === 0).length,
    unknownAgentRests: unknownByDate.reduce((sum, count) => sum + count, 0),
    unknownByDate,
  };
}
