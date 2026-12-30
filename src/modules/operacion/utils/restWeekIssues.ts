// Las validaciones de los descansos de la semana (T-049): cuáles chocan con lo programado y qué
// conviene mirar.
//
// Lógica pura, igual que `shiftWeekIssues.ts`, y con sus mismos criterios: un hallazgo por agente y
// por regla con los días adentro, y lo que no se puede juzgar se dice en vez de callarse.
//
// **Avisan y no bloquean.** Lo que frena una asignación sigue siendo `restCellBlock`.
//
// **Qué es un conflicto con el turno.** Que el día tenga turno no lo es: se descansa de un día que
// tenía jornada, y esa es justamente la condición para asignar. El choque es que el día conserve
// actividades programadas, que mientras descanse nadie va a cubrir.

import { weekdayOf } from "@/lib/utils/week";

import type { AbsenceStatus } from "../types/absenceStatus";
import type { IsoDate } from "../types/primitives";
import type { DayProgram, WeekProgram } from "../types/program";
import { agentsLabel, agree } from "./format";
import type { RestMatrix, RestMatrixRow } from "./restMatrix";
import { formatWeekdayList } from "./shiftAssignmentForm";

/**
 * Desde qué parte de los agentes se avisa que descansan muchos el mismo día.
 *
 * Con un descanso por persona repartido parejo le toca a uno de cada siete por día, un 14 %. Un
 * cuarto es casi el doble: ya no es el reparto, es un día cargado.
 */
export const CROWDED_REST_SHARE = 0.25;

/** Con uno solo descansando no hay "muchos", por chica que sea la campaña. */
const CROWDED_REST_MIN = 2;

export type RestIssueRule = "programmed-work" | "other-absence" | "no-rest";

/** Un hallazgo de un agente. */
export interface RestAgentIssue {
  rule: RestIssueRule;
  row: RestMatrixRow;
  /** Los días a los que apunta, en orden. */
  dates: readonly IsoDate[];
  /** El problema ya escrito, sin el nombre del agente. */
  message: string;
}

/** Un día en el que descansan muchos a la vez. */
export interface CrowdedRestDay {
  date: IsoDate;
  message: string;
}

export interface RestWeekIssues {
  /** Descansos que chocan con lo que el día tiene programado: hay que corregirlos. */
  conflicts: readonly RestAgentIssue[];
  /** Agentes con turno y sin ningún descanso en la semana. */
  withoutRest: readonly RestAgentIssue[];
  crowdedDays: readonly CrowdedRestDay[];
  /** Las reglas que no se pudieron evaluar y por qué. */
  unavailable: readonly string[];
}

function daysLabel(dates: readonly IsoDate[]): string {
  return formatWeekdayList(dates.map((date) => weekdayOf(date)));
}

/**
 * La ausencia de día completo que el día tiene programada además del descanso, o `null`.
 *
 * Solo las que bloquean turnos —vacaciones, incapacidad, permiso—: un break o un almuerzo son parte
 * de una jornada. La misma con la que se registró el descanso no choca consigo misma.
 */
function otherAbsenceOf(
  day: DayProgram,
  blocking: ReadonlyMap<string, AbsenceStatus>,
): AbsenceStatus | null {
  // Un backend anterior a T-048 no dice con qué estado se descansa: sin eso, la propia ausencia del
  // descanso parecería otra.
  if (day.rest_status_id === null) return null;

  for (const { content } of day.segments) {
    if (content.kind !== "absence" || content.status_id === day.rest_status_id) continue;
    const status = blocking.get(content.status_id);
    if (status !== undefined) return status;
  }
  return null;
}

/** Los choques de un agente: lo que sus días de descanso todavía tienen programado. */
function conflictsOf(
  row: RestMatrixRow,
  days: readonly DayProgram[],
  blocking: ReadonlyMap<string, AbsenceStatus>,
): RestAgentIssue[] {
  const resting = days.filter((day) => day.is_rest);
  const worked = resting
    .filter((day) => day.segments.some(({ content }) => content.kind === "activity"))
    .map((day) => day.date);
  const absent = resting.flatMap((day) => {
    const status = otherAbsenceOf(day, blocking);
    return status === null ? [] : [{ date: day.date, name: status.name }];
  });

  const issues: RestAgentIssue[] = [];
  if (worked.length > 0) {
    issues.push({
      rule: "programmed-work",
      row,
      dates: worked,
      message:
        `Descansa el ${daysLabel(worked)} y ${agree(worked.length, "ese día tiene", "esos días tienen")} ` +
        "actividades programadas que no se van a cubrir.",
    });
  }
  if (absent.length > 0) {
    issues.push({
      rule: "other-absence",
      row,
      dates: absent.map((it) => it.date),
      message: `El descanso cae sobre otra ausencia: ${absent
        .map((it) => `${daysLabel([it.date])}, ${it.name}`)
        .join(" · ")}.`,
    });
  }
  return issues;
}

/**
 * Los hallazgos de la semana.
 *
 * `program` es `null` mientras la semana programada no llegó: sin ella no se ve con qué choca cada
 * descanso. `statuses` es el catálogo completo, también los deshabilitados, porque un día guardado
 * puede seguir apuntando a uno; `null` si no se pudo leer.
 */
export function buildRestWeekIssues(
  matrix: RestMatrix,
  program: WeekProgram | null,
  statuses: readonly AbsenceStatus[] | null,
): RestWeekIssues {
  const unavailable: string[] = [];
  if (program === null) {
    unavailable.push(
      "No se sabe si los descansos chocan con lo programado: falta la programación de la semana.",
    );
  } else if (statuses === null) {
    unavailable.push(
      "No se sabe si los descansos caen sobre vacaciones o incapacidades: falta el catálogo de estados.",
    );
  }

  const blocking = new Map(
    (statuses ?? []).filter((it) => it.blocks_shifts).map((it) => [it.id, it]),
  );
  const daysByAgent = new Map((program?.agents ?? []).map((it) => [it.agent_id, it.days]));

  const conflicts = matrix.rows.flatMap((row) =>
    conflictsOf(row, daysByAgent.get(row.agentId) ?? [], blocking),
  );

  const withoutRest = matrix.rows.flatMap((row): RestAgentIssue[] => {
    if (row.restCount > 0) return [];
    const dates = row.cells.filter((cell) => cell.hasShift === true).map((cell) => cell.date);
    // Sin ningún turno no hay de qué descansar: esa semana está sin armar, y eso ya lo dice la
    // matriz de turnos. Sin la programación leída no se sabe, así que se señala igual.
    if (program !== null && dates.length === 0) return [];
    return [
      {
        rule: "no-rest",
        row,
        dates,
        message:
          dates.length === 0
            ? "Sin ningún descanso registrado en la semana."
            : `Sin ningún descanso registrado en la semana. Tiene turno el ${daysLabel(dates)}.`,
      },
    ];
  });

  const total = matrix.rows.length;
  const crowdedDays = matrix.dates.flatMap((date, index): CrowdedRestDay[] => {
    const count = matrix.countByDate[index];
    if (count < CROWDED_REST_MIN || count / total <= CROWDED_REST_SHARE) return [];
    return [
      {
        date,
        message: `Descansan ${agentsLabel(count)} de ${total}, el ${Math.round((count / total) * 100)} %.`,
      },
    ];
  });

  return { conflicts, withoutRest, crowdedDays, unavailable };
}

/** Lo que el panel encontró, en una línea. Sin hallazgos no afirma lo que no se pudo mirar. */
export function restWeekIssuesLabel(issues: RestWeekIssues): string {
  const review = issues.withoutRest.length + issues.crowdedDays.length;
  const parts: string[] = [];
  if (issues.conflicts.length > 0) {
    parts.push(
      `${issues.conflicts.length} ${agree(issues.conflicts.length, "cosa que corregir", "cosas que corregir")}`,
    );
  }
  if (review > 0) parts.push(`${review} para revisar`);
  if (parts.length > 0) return `${parts.join(" · ")}.`;

  return issues.unavailable.length === 0
    ? "Ninguna regla encontró problemas en esta semana."
    : "Las reglas que se pudieron evaluar no encontraron problemas.";
}
