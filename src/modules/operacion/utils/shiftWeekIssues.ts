// Las validaciones de la semana de turnos (T-040): qué hay que corregir antes de programar y qué
// solo hay que revisar.
//
// Lógica pura: recibe la matriz ya armada y el resumen de horas ya calculado, y devuelve una lista
// de hallazgos. Sin React y sin red, igual que el resto de `utils/`.
//
// **No recalcula nada que ya esté calculado.** Los días sin turno los cuenta `buildShiftMatrix` y la
// diferencia contra lo contratado la arma `buildHoursSummaries` (T-041): acá se leen esos resultados
// y se escriben como hallazgos. Volver a derivarlos dejaría dos cuentas del mismo número en la misma
// pantalla, que es la forma más corta de que empiecen a no coincidir.
//
// **Lo que no se puede juzgar no se calla.** Cada regla necesita un dato que puede no estar: los días
// sin turno necesitan los descansos leídos —sin ellos, el que descansa parece que no tiene turno—,
// la operación necesita una campaña resuelta y la diferencia necesita el maestro. Sin ese dato la
// regla no afirma lo contrario: se informa que no se pudo evaluar. Una semana "sin problemas" porque
// no se pudo mirar es peor que una semana con problemas a la vista.
//
// **Ninguna de estas reglas bloquea nada**, y no por falta de ganas: la matriz es una pantalla de
// consulta, no manda nada que se pueda frenar. "Error" es lo que impide programar esa semana y
// "advertencia" lo que Planeación puede dejar así a propósito. Lo que de verdad bloquea un envío
// sigue siendo la validación de cada formulario.

import { weekdayOf } from "@/lib/utils/week";

import { minutesOf } from "../engine/time";
import type { IsoDate, TimeRange } from "../types/primitives";
import { agentsLabel, agree, formatTimeRangeLabel } from "./format";
import { formatHours, formatWeekdayList } from "./shiftAssignmentForm";
import { formatHoursDifference, type AgentHoursSummary } from "./shiftHoursSummary";
import type { ShiftMatrix, ShiftMatrixRow } from "./shiftMatrix";
import type { OperatingRange } from "./shiftTemplateForm";

/**
 * Si el hallazgo impide programar la semana o solo pide mirarla.
 *
 * La diferencia es de quién decide: un día sin jornada no se puede programar —la grilla no tiene
 * dónde poner las actividades—, mientras que una jornada fuera de la operación o una semana que se
 * aparta del contrato pueden ser exactamente lo que se quiso cargar.
 */
export type ShiftIssueSeverity = "error" | "warning";

/** Qué regla lo encontró. Sirve para agrupar y para no repetir el mismo texto en dos lugares. */
export type ShiftIssueRule = "missing-shift" | "outside-operating" | "contracted-hours";

export interface ShiftWeekIssue {
  severity: ShiftIssueSeverity;
  rule: ShiftIssueRule;
  agentId: string;
  /** El nombre con el que la matriz lo muestra: es por quién se lo va a buscar en la tabla. */
  agentName: string;
  /**
   * Los días a los que apunta, en orden.
   *
   * Vacío cuando la regla es de la semana entera y no de un día: las horas contratadas son
   * semanales, así que señalar un día sería señalar cualquiera.
   */
  dates: readonly IsoDate[];
  /** El problema, ya escrito y sin el nombre del agente: lo pone quien lo pinta. */
  message: string;
}

export interface ShiftWeekIssues {
  /** Lo que hay que corregir antes de programar. */
  errors: readonly ShiftWeekIssue[];
  /** Lo que se puede dejar así, pero conviene mirar. */
  warnings: readonly ShiftWeekIssue[];
  /** Las reglas que no se pudieron evaluar y por qué, ya escrito. */
  unavailable: readonly string[];
  /** Los agentes con al menos un hallazgo. Es lo que recorta la matriz. */
  agentIds: readonly string[];
}

export interface ShiftWeekIssuesOptions {
  /**
   * El horario operativo de la campaña que se está mirando, o `null` si no hay ninguna resuelta.
   *
   * Sin él, la regla de la operación no se evalúa: la jornada no se compara contra nada.
   */
  operatingRange: OperatingRange | null;
  /** El resumen de horas de T-041, indexado por agente. */
  summaries: Record<string, AgentHoursSummary>;
  /**
   * Los descansos de la semana se pudieron leer.
   *
   * Sin ellos, `buildShiftMatrix` marca como "sin turno" también a quien descansa (los dos llegan
   * con `shift: null`), así que la regla señalaría agentes que no tienen ningún hueco.
   */
  restsKnown: boolean;
  /** El maestro de agentes llegó, así que hay contratos contra los que comparar. */
  contractsKnown: boolean;
}

/** Los días de una fila que quedaron sin turno. Los de descanso no están: la matriz ya los separa. */
function missingDatesOf(row: ShiftMatrixRow): IsoDate[] {
  return row.cells.filter((cell) => cell.kind === "none").map((cell) => cell.date);
}

/** Los días escritos como los nombra la semana: "lunes, martes y viernes". */
function daysLabel(dates: readonly IsoDate[]): string {
  return formatWeekdayList(dates.map((date) => weekdayOf(date)));
}

/** El día de la semana solo, en minúscula, para nombrarlo dentro de una oración. */
function weekdayLabelOf(date: IsoDate): string {
  return formatWeekdayList([weekdayOf(date)]);
}

/** Si esa jornada se sale del horario operativo. Intervalo semiabierto, igual que el resto. */
function isOutsideOperating(shift: TimeRange, range: OperatingRange): boolean {
  return (
    minutesOf(shift.start) < minutesOf(range.operatingStart) ||
    minutesOf(shift.end) > minutesOf(range.operatingEnd)
  );
}

/**
 * Los hallazgos de la semana, separados por severidad.
 *
 * Un hallazgo por agente y por regla, no uno por celda: una semana de veinte agentes sin programar
 * daría ciento cuarenta líneas que dicen lo mismo, y la lista dejaría de poder leerse. Los días van
 * dentro del hallazgo, que es lo que lo ubica.
 */
export function buildShiftWeekIssues(
  matrix: ShiftMatrix,
  { operatingRange, summaries, restsKnown, contractsKnown }: ShiftWeekIssuesOptions,
): ShiftWeekIssues {
  const errors: ShiftWeekIssue[] = [];
  const warnings: ShiftWeekIssue[] = [];
  const unavailable: string[] = [];
  const withIssues = new Set<string>();

  if (!restsKnown) {
    unavailable.push(
      "Los días sin turno no se pueden afirmar: no se pudieron leer los descansos de la semana, y un día de descanso llega igual que un día sin turno.",
    );
  }

  if (operatingRange === null) {
    unavailable.push(
      "Las jornadas no se comparan contra el horario de la operación: todavía no hay campaña resuelta.",
    );
  }

  if (!contractsKnown) {
    unavailable.push(
      "Las horas de la semana no se comparan contra lo contratado: no se pudo leer el maestro de agentes.",
    );
  }

  for (const row of matrix.rows) {
    const base = { agentId: row.agentId, agentName: row.fullName };

    if (restsKnown && row.missingDays > 0) {
      const dates = missingDatesOf(row);
      errors.push({
        ...base,
        severity: "error",
        rule: "missing-shift",
        dates,
        // La semana entera se dice entera: enumerar los siete días para decir que no hay ninguno es
        // más largo y se entiende peor.
        message:
          dates.length === matrix.dates.length
            ? "Sin turno en toda la semana: no hay jornada que programar."
            : `Sin turno el ${daysLabel(dates)}.`,
      });
      withIssues.add(row.agentId);
    }

    if (operatingRange !== null) {
      // `flatMap` y no `filter` + `map`: es lo que estrecha `shift` a `TimeRange` sin escribir un
      // predicado de tipo para descartar el `null` que la condición ya descartó.
      const outside = row.cells.flatMap((cell) =>
        cell.shift !== null && isOutsideOperating(cell.shift, operatingRange)
          ? [{ date: cell.date, shift: cell.shift }]
          : [],
      );

      if (outside.length > 0) {
        warnings.push({
          ...base,
          severity: "warning",
          rule: "outside-operating",
          dates: outside.map((it) => it.date),
          // Con la jornada de cada día y no solo con los días: el aviso es sobre el horario, así que
          // sin las horas habría que ir a buscarlas a la tabla para saber de qué se habla.
          message:
            `Jornada fuera de la operación de ${operatingRange.campaignName} ` +
            `(${operatingRange.operatingStart} a ${operatingRange.operatingEnd}): ` +
            `${outside
              .map((it) => `${weekdayLabelOf(it.date)} ${formatTimeRangeLabel(it.shift)}`)
              .join(" · ")}.`,
        });
        withIssues.add(row.agentId);
      }
    }

    const summary = summaries[row.agentId];
    if (
      contractsKnown &&
      summary !== undefined &&
      summary.contractedHours !== null &&
      summary.difference !== null &&
      (summary.kind === "excess" || summary.kind === "deficit")
    ) {
      warnings.push({
        ...base,
        severity: "warning",
        rule: "contracted-hours",
        dates: [],
        message:
          `La semana le deja ${formatHours(summary.scheduledHours)} contra ` +
          `${formatHours(summary.contractedHours)} contratadas ` +
          `(${formatHoursDifference(summary.difference)}).`,
      });
      withIssues.add(row.agentId);
    }
  }

  return {
    errors,
    warnings,
    unavailable,
    // En el orden de la matriz y no en el que los fue encontrando: es el orden en que las filas se
    // ven, que es por donde quien corrige las va a recorrer.
    agentIds: matrix.rows.filter((row) => withIssues.has(row.agentId)).map((row) => row.agentId),
  };
}

/**
 * Lo que el panel encontró, en una línea.
 *
 * Está acá y no en el componente por el mismo motivo que el resto del texto derivado del módulo: es
 * una regla de redacción sobre conteos —qué se dice con cero, con uno y con varios—, y probarla no
 * tiene que obligar a montar la pantalla.
 *
 * **Sin hallazgos no dice lo mismo según se haya podido mirar todo**: "ninguna regla encontró
 * problemas" con una regla sin evaluar sería afirmar más de lo que se sabe.
 */
export function shiftWeekIssuesLabel(issues: ShiftWeekIssues): string {
  const { errors, warnings, unavailable, agentIds } = issues;

  if (errors.length === 0 && warnings.length === 0) {
    return unavailable.length === 0
      ? "Ninguna regla encontró problemas en esta semana."
      : "Las reglas que se pudieron evaluar no encontraron problemas.";
  }

  const parts: string[] = [];
  if (errors.length > 0) {
    parts.push(
      `${errors.length} ${agree(errors.length, "cosa que corregir", "cosas que corregir")}`,
    );
  }
  if (warnings.length > 0) parts.push(`${warnings.length} para revisar`);

  return `${parts.join(" · ")}, en ${agentsLabel(agentIds.length)}.`;
}
