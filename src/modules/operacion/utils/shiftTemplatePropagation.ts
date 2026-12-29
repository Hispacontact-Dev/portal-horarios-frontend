// Lógica pura de la propagación controlada de T-035: qué alcanza reprogramar un turno ya asignado,
// qué días quedan afuera y qué lote hay que mandar.
//
// Va acá y no en el hook por la misma razón que el resto de `utils/`: son reglas que se prueban con
// valores, sin montar React ni tocar la red. El hook (`useShiftTemplatePropagation`) les pone las
// lecturas y la escritura.
//
// **La propagación no es un endpoint, son dos.** Editar la plantilla (`PUT /turnos/{id}`) no
// reescribe nada: la asignación guarda `start` y `end` literales por agente-día
// (`ops_schedule_service.assign_shift`), que es justo lo que hace que un turno se pueda modificar
// sin reconstruir la programación (brief §6). Reprogramar lo ya asignado es un
// `POST /asignaciones-turno` aparte, y por eso es una decisión explícita de quien edita y no un
// efecto del guardado.
//
// **Los agentes se eligen a mano, y no es una comodidad.** `GET /programacion` entrega la jornada de
// cada agente-día como `{start, end}` sin `template_id` (`ops_program_service._day_payload`), así
// que no hay forma de preguntarle al backend quiénes tienen *esta* plantilla: lo único que llega es
// el conteo `agents_using` de la biblioteca. Deducirlo comparando horas contaría también a los
// turnos personalizados que casualmente coincidan, que son otra cosa (T-033). Mientras el contrato
// no exponga las asignaciones por plantilla, la selección la hace Planeación.

import { addWeeks, parseISODate, toISODate, weekdayOf } from "@/lib/utils/week";

import { minutesOf } from "../engine/time";
import { weekStartOf } from "../engine/week";
import type { IsoDate, Weekday } from "../types/primitives";
import type { ProgramSegment, WeekProgram } from "../types/program";
import type { ShiftAssignmentResult } from "../types/shift";
import { weekEndOf } from "./shiftAssignmentForm";

/**
 * Hasta dónde llega la propagación, contando desde la semana de la fecha elegida.
 *
 * **El tope lo pone el cliente porque nadie más puede**, igual que en `useAgentActivityImpact`:
 * `GET /programacion` contesta de a una semana, así que cada semana de la ventana es una lectura, y
 * "desde una fecha" sin final sería una ráfaga infinita de peticiones. Cinco semanas —la de la fecha
 * más cuatro— es la misma ventana que ya usa el impacto del maestro de agentes.
 */
export const PROPAGATION_WEEKS = 5;

/** Qué alcanza el guardado de la edición. */
export type ShiftTemplateScope = "template" | "propagate";

export interface ShiftTemplatePropagationValues {
  scope: ShiftTemplateScope;
  /** Desde qué fecha se reprograma. Solo se usa con `scope === "propagate"`. */
  from: string;
  /** Los agentes elegidos para reprogramar. */
  agentIds: readonly string[];
}

export type ShiftTemplatePropagationField = "from" | "agentIds";

/** Un mensaje por campo con problema. Un campo sin entrada es un campo sin error. */
export type ShiftTemplatePropagationErrors = Partial<
  Record<ShiftTemplatePropagationField, string>
>;

/** Con qué arranca el bloque de alcance: sin propagar, desde hoy y sin nadie elegido. */
export function emptyPropagationValues(today: IsoDate): ShiftTemplatePropagationValues {
  return { scope: "template", from: today, agentIds: [] };
}

/**
 * Lo que falta o está mal en el alcance antes de salir a la red, o un objeto vacío si sirve.
 *
 * **Solo hacia adelante.** Es la misma ventana que cuenta `agents_using` ("de hoy en adelante") y la
 * misma que el producto puede sostener: reprogramar una semana ya pasada cambiaría lo que la gente
 * ya trabajó, que no es lo que "modificar un turno" quiere decir.
 */
export function validatePropagation(
  values: ShiftTemplatePropagationValues,
  today: IsoDate,
): ShiftTemplatePropagationErrors {
  if (values.scope === "template") return {};

  const errors: ShiftTemplatePropagationErrors = {};

  if (values.from === "") {
    errors.from = "Hay que elegir desde qué fecha se reprograma";
  } else if (values.from < today) {
    // Comparación de texto: dos fechas ISO se ordenan igual como cadenas que como fechas.
    errors.from = "No se puede reprogramar hacia atrás: elegí hoy o una fecha posterior";
  }

  if (values.agentIds.length === 0) {
    errors.agentIds = "Hay que elegir al menos un agente para reprogramar";
  }

  return errors;
}

/** Los lunes de la ventana, desde el de la fecha elegida. Son las semanas que hay que leer. */
export function propagationWeekStarts(from: IsoDate): IsoDate[] {
  // `addWeeks` no muta su argumento, así que el mismo lunes sirve de ancla para toda la ventana.
  // Mismo recurso que `impactWeekStarts` en `useAgentActivityImpact`.
  const monday = parseISODate(weekStartOf(from));
  return Array.from({ length: PROPAGATION_WEEKS }, (_, offset) =>
    toISODate(addWeeks(monday, offset)),
  );
}

/** La jornada nueva y a quiénes alcanza, que es lo que se compara contra lo ya programado. */
export interface ShiftPropagationTarget {
  agentIds: readonly string[];
  from: IsoDate;
  start: string;
  end: string;
  weekdays: readonly Weekday[];
}

/** Cuántos agentes toca una fecha, separados por qué les pasa. */
export interface DatePropagation {
  date: IsoDate;
  /** Tenían jornada ese día y pasan a la nueva. */
  reassigned: number;
  /** No tenían jornada y pasan a tenerla, porque el turno nuevo incluye ese día. */
  added: number;
  /** Tenían jornada y la conservan: el turno nuevo ya no incluye ese día, así que no se toca. */
  kept: number;
}

/** Un agente con actividades programadas que no entran en la jornada nueva. */
export interface AgentOutsideActivities {
  agentId: string;
  agentName: string;
  /** Cuántos tramos con actividad le quedan fuera del turno nuevo. */
  activities: number;
}

export interface WeekShiftPropagation {
  weekStart: IsoDate;
  /** Las fechas alcanzadas, en orden. */
  dates: DatePropagation[];
  /** Los agentes con actividades que quedan fuera, en el orden en que vinieron. */
  outside: AgentOutsideActivities[];
  /** Los agentes distintos cuya jornada cambia en la semana. */
  agentIds: string[];
}

/**
 * Qué le pasa a una semana ya programada si se reprograma el turno, o `null` si no la toca.
 *
 * **Solo mira semanas en construcción**, por el mismo motivo que `weekActivityImpact`: una semana
 * publicada es la que el agente ya está viendo, y reacomodarla exige motivo y notificación (T-069,
 * T-084). El estado viaja en la misma respuesta, así que no hace falta preguntarle aparte a
 * `GET /semanas`.
 *
 * Las tres cosas que pueden pasarle a un agente-día son distintas y se cuentan aparte:
 *
 * - **reasignado**: tenía jornada y el turno nuevo incluye ese día, así que se sobrescribe.
 * - **agregado**: no tenía jornada y el turno nuevo incluye ese día, así que pasa a tener turno.
 * - **conservado**: tenía jornada y el turno nuevo ya **no** incluye ese día. El lote no lo toca
 *   —`POST /asignaciones-turno` solo escribe los días elegidos—, así que ese día se queda con la
 *   jornada vieja. Es lo que hay que avisar antes de confirmar: quitarle el sábado a un turno no le
 *   quita el sábado a nadie.
 *
 * Las actividades **no se tocan nunca**: el lote escribe la asignación de turno, no la programación
 * (son dos colecciones distintas en el backend). Por eso las que caen dentro de la jornada nueva se
 * preservan solas, y lo único que hace falta es contar las que quedarían fuera.
 */
export function weekShiftPropagation(
  program: WeekProgram,
  target: ShiftPropagationTarget,
): WeekShiftPropagation | null {
  if (program.state !== "draft") return null;

  const chosen = new Set(target.agentIds);
  const weekdays = new Set(target.weekdays);
  const start = minutesOf(target.start);
  const end = minutesOf(target.end);

  const byDate = new Map<IsoDate, DatePropagation>();
  const outside: AgentOutsideActivities[] = [];
  const agentIds: string[] = [];

  for (const agent of program.agents) {
    if (!chosen.has(agent.agent_id)) continue;

    let touched = false;
    let activities = 0;

    for (const day of agent.days) {
      // Lo anterior a la fecha elegida no entra en el lote, así que tampoco en la vista previa.
      if (day.date < target.from) continue;

      const inNewShift = weekdays.has(weekdayOf(day.date));
      const hasShift = day.shift !== null;
      if (!inNewShift && !hasShift) continue;

      const counts = byDate.get(day.date) ?? { date: day.date, reassigned: 0, added: 0, kept: 0 };
      if (!inNewShift) {
        counts.kept += 1;
      } else {
        if (hasShift) counts.reassigned += 1;
        else counts.added += 1;
        touched = true;
        activities += outsideActivityCount(day.segments, start, end);
      }
      byDate.set(day.date, counts);
    }

    if (touched) agentIds.push(agent.agent_id);
    if (activities > 0) {
      outside.push({ agentId: agent.agent_id, agentName: agent.full_name, activities });
    }
  }

  if (byDate.size === 0) return null;

  return {
    weekStart: program.week_start,
    // Ordenadas: el mapa las guarda en el orden en que aparecieron, que depende de cómo vinieron
    // los agentes en la respuesta y haría saltar los días entre dos lecturas de lo mismo.
    dates: [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)),
    outside,
    agentIds,
  };
}

/** Cuántos tramos con actividad del día no entran enteros en la jornada nueva. */
function outsideActivityCount(
  segments: readonly ProgramSegment[],
  start: number,
  end: number,
): number {
  let count = 0;
  for (const segment of segments) {
    // Las ausencias no se cuentan: un día de vacaciones no es trabajo que se caiga del turno, y el
    // motor de cobertura ya las trata aparte (`engine/coverage.ts`).
    if (segment.content.kind !== "activity") continue;
    if (minutesOf(segment.start) < start || minutesOf(segment.end) > end) count += 1;
  }
  return count;
}

export interface ShiftPropagationSummary {
  /** Semanas en construcción con algo que tocar. */
  weeks: number;
  /** Agentes distintos cuya jornada cambia. */
  agentCount: number;
  /** Agente-días que pasan a la jornada nueva (reasignados más agregados). */
  dayCount: number;
  /** Agente-días que conservan su jornada anterior porque el turno nuevo ya no los incluye. */
  keptCount: number;
  /** Tramos con actividad que quedarían fuera de la jornada nueva. */
  outsideActivities: number;
}

/**
 * El total de la ventana.
 *
 * Los agentes se cuentan uniendo los conjuntos de cada semana y no sumando: el mismo agente aparece
 * en varias semanas de la ventana, y sumar los conteos lo contaría una vez por semana. Los
 * agente-días sí se suman, porque son pares distintos por definición.
 */
export function summarizePropagation(
  weeks: readonly WeekShiftPropagation[],
): ShiftPropagationSummary {
  const agents = new Set<string>();
  let dayCount = 0;
  let keptCount = 0;
  let outsideActivities = 0;

  for (const week of weeks) {
    for (const id of week.agentIds) agents.add(id);
    for (const date of week.dates) {
      dayCount += date.reassigned + date.added;
      keptCount += date.kept;
    }
    for (const agent of week.outside) outsideActivities += agent.activities;
  }

  return {
    weeks: weeks.length,
    agentCount: agents.size,
    dayCount,
    keptCount,
    outsideActivities,
  };
}

/** El rango que se le manda al backend por cada semana en construcción alcanzada. */
export interface PropagationRange {
  startDate: IsoDate;
  endDate: IsoDate;
}

/**
 * El rango de una semana, recortado por la fecha desde la que se reprograma.
 *
 * **Un rango por semana y no uno solo de punta a punta**, aunque el endpoint acepte cualquier rango:
 * la ventana puede tener semanas publicadas en el medio, y un rango continuo las pisaría sin que
 * nadie lo haya pedido. Mandando una llamada por semana en construcción, las publicadas simplemente
 * no entran.
 */
export function propagationRangeOf(weekStart: IsoDate, from: IsoDate): PropagationRange {
  return {
    startDate: weekStart < from ? from : weekStart,
    endDate: weekEndOf(weekStart),
  };
}

/**
 * Los resultados de las llamadas por semana, leídos como uno solo.
 *
 * Los agentes asignados se unen; los saltados se juntan sin repetir, porque un motivo que voltea al
 * agente entero —inactivo, por ejemplo— vuelve igual en cada una de las semanas del lote y listarlo
 * cinco veces diría cinco problemas donde hay uno.
 */
export function mergeShiftAssignmentResults(
  results: readonly ShiftAssignmentResult[],
): ShiftAssignmentResult {
  const assigned = new Set<string>();
  const skipped = new Map<string, ShiftAssignmentResult["skipped"][number]>();

  for (const result of results) {
    for (const id of result.assigned_agent_ids) assigned.add(id);
    for (const entry of result.skipped) {
      skipped.set(`${entry.agent_id}|${entry.skipped_date ?? ""}|${entry.reason}`, entry);
    }
  }

  return { assigned_agent_ids: [...assigned], skipped: [...skipped.values()] };
}

/** Un motivo por el que algunos agentes quedaron enteros afuera, con cuántos fueron. */
export interface SkippedReasonCount {
  reason: string;
  agents: number;
}

/** Un día que quedó afuera para algunos agentes, con cuántos fueron. */
export interface SkippedDateCount {
  date: IsoDate;
  reason: string;
  agents: number;
}

export interface ShiftPropagationOutcome {
  /** Cuántos agentes quedaron con la jornada nueva en al menos un día. */
  assignedAgents: number;
  /** Lo que volteó a un agente entero, agrupado por motivo. */
  skippedAgents: SkippedReasonCount[];
  /** Los días sueltos que quedaron afuera, agrupados por fecha y motivo. */
  skippedDates: SkippedDateCount[];
}

/**
 * Lo que contestó el lote, agrupado para leerlo de un vistazo.
 *
 * **Agrupado por motivo y por fecha, no por agente**, y es deliberado: una propagación de veinte
 * agentes por cinco semanas puede volver con cien renglones de "descansa ese día", que como lista
 * no dice nada y como "el martes 29 descansan 12 agentes" sí. El detalle por agente ya está en la
 * grilla, que es donde se corrige.
 */
export function shiftPropagationOutcome(
  result: ShiftAssignmentResult,
): ShiftPropagationOutcome {
  const byReason = new Map<string, number>();
  const byDate = new Map<string, SkippedDateCount>();

  for (const entry of result.skipped) {
    if (entry.skipped_date === null) {
      byReason.set(entry.reason, (byReason.get(entry.reason) ?? 0) + 1);
      continue;
    }
    const key = `${entry.skipped_date}|${entry.reason}`;
    const current = byDate.get(key);
    if (current === undefined) {
      byDate.set(key, { date: entry.skipped_date, reason: entry.reason, agents: 1 });
    } else {
      current.agents += 1;
    }
  }

  return {
    assignedAgents: result.assigned_agent_ids.length,
    skippedAgents: [...byReason.entries()].map(([reason, agents]) => ({ reason, agents })),
    skippedDates: [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)),
  };
}
