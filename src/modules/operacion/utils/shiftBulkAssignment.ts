// Asignación masiva de turnos y patrones (T-037): a quiénes, desde cuándo y qué jornada cada día.
//
// Mismo reparto que el resto del módulo: acá las reglas que se prueban con valores —sin React y sin
// red—, y en `useShiftBulkAssignment` el estado, las lecturas y el lote.
//
// **Un patrón son varias llamadas, no un payload nuevo.** `POST /asignaciones-turno` lleva una sola
// jornada (`start`, `end`, `weekdays`), así que "lunes a viernes turno A y sábado turno B" son dos
// llamadas con los mismos agentes y el mismo rango. Se agrupa por plantilla y no se manda un día por
// llamada: con el patrón corriente son dos escrituras en vez de seis.
//
// **Las semanas también se mandan de a una.** El endpoint acepta un rango de fechas largo, pero el
// lote lo parte por semana para poder saltear las publicadas, que el backend no distingue
// (`ops_schedule_service.assign_shift` no mira el estado de la semana). Es el mismo criterio de la
// propagación de T-035, y de ahí se reusan `propagationRangeOf`, `mergeShiftAssignmentResults` y
// `shiftPropagationOutcome`: son del lote de asignaciones, no de la propagación, y duplicarlos
// dejaría dos formas distintas de recortar el mismo rango y de leer el mismo `skipped`.

import { WEEKDAY_ORDER } from "@/lib/utils/constants";
import { addWeeks, parseISODate, toISODate } from "@/lib/utils/week";

import { minutesOf } from "../engine/time";
import { weekStartOf } from "../engine/week";
import type { IsoDate, Weekday } from "../types/primitives";
import type { ShiftAssignmentInput, ShiftTemplate } from "../types/shift";
import { agree } from "./format";
import type { OperatingRange } from "./shiftTemplateForm";
import type { PropagationRange } from "./shiftTemplatePropagation";
import { shiftTemplateDurationMinutes } from "./shiftTemplatesFilters";

const MINUTES_PER_HOUR = 60;

/**
 * Cuántas semanas consecutivas puede abarcar un lote como máximo.
 *
 * El mismo tope que la propagación de T-035, y por el mismo motivo: cada semana del rango es una
 * lectura para saber su estado y una escritura por jornada del patrón, así que el tope es lo que
 * mantiene el lote en una cantidad de llamadas que se puede informar. No es un límite del backend:
 * `start_date` y `end_date` son fechas libres.
 */
export const MAX_BULK_WEEKS = 5;

/** El valor del patrón para un día que no se programa. Es lo que un `<select>` puede tener. */
export const NO_SHIFT_VALUE = "";

/**
 * Lo elegido en el panel.
 *
 * `pattern` es el patrón entero: una plantilla por día de la semana, o `NO_SHIFT_VALUE` en los días
 * que el lote no toca. El "turno único" no es otro modo ni otro tipo: es el mismo patrón con la
 * misma plantilla repetida en varios días.
 *
 * `from` es desde qué día se asigna y `weeks` cuántas semanas abarca. El rango se guarda así —una
 * fecha y una cantidad de semanas, no dos fechas— porque es lo que el patrón necesita para
 * significar algo: con un fin arbitrario, "sábado turno B" alcanzaría una cantidad distinta de
 * sábados según dónde caiga el corte. La primera semana arranca en `from`, no en su lunes (ver
 * `propagationRangeOf`): los días del patrón anteriores a esa fecha no se escriben.
 */
export interface ShiftBulkAssignmentValues {
  agentIds: readonly string[];
  from: IsoDate;
  weeks: number;
  pattern: Readonly<Record<Weekday, string>>;
}

export type ShiftBulkAssignmentField = keyof ShiftBulkAssignmentValues;

/** Un mensaje por campo con problema. Un campo sin entrada es un campo sin error. */
export type ShiftBulkAssignmentErrors = Partial<Record<ShiftBulkAssignmentField, string>>;

/** El patrón vacío: ningún día programado. */
export function emptyBulkPattern(): Record<Weekday, string> {
  return WEEKDAY_ORDER.reduce<Record<Weekday, string>>(
    (acc, day) => ({ ...acc, [day]: NO_SHIFT_VALUE }),
    {} as Record<Weekday, string>,
  );
}

/**
 * El patrón que precarga la acción "Asignar" de una fila: ese turno en los días que el turno tiene.
 *
 * Es el caso corriente —asignarle a varios agentes el turno que se está mirando— y arranca del dato
 * que la plantilla ya trae, en vez de hacer elegir siete veces lo mismo. Los días que la plantilla
 * no programa quedan libres: el patrón se completa desde ahí si hace falta.
 */
export function patternFromTemplate(template: ShiftTemplate): Record<Weekday, string> {
  return WEEKDAY_ORDER.reduce<Record<Weekday, string>>(
    (acc, day) => ({
      ...acc,
      [day]: template.weekdays.includes(day) ? template.id : NO_SHIFT_VALUE,
    }),
    {} as Record<Weekday, string>,
  );
}

/**
 * Con qué valores nace el panel.
 *
 * Sin agentes, desde hoy y con una sola semana: a quiénes alcanza el lote es justo lo que se viene a
 * decidir, y precargar más de una semana escribiría semanas que nadie eligió.
 */
export function emptyBulkValues(today: IsoDate): ShiftBulkAssignmentValues {
  return { agentIds: [], from: today, weeks: 1, pattern: emptyBulkPattern() };
}

/** Una jornada del patrón: la plantilla y los días que la reciben. */
export interface ShiftPatternGroup {
  template: ShiftTemplate;
  /** En orden de semana, no en el que se fueron eligiendo. */
  weekdays: Weekday[];
}

/**
 * El patrón leído como lo que se va a mandar: una entrada por plantilla, con sus días.
 *
 * Los días que apuntan a una plantilla que ya no está en la biblioteca **se descartan en silencio**,
 * y es a propósito: la biblioteca pudo cambiar en otra pestaña mientras el panel estaba abierto, y
 * mandar un `template_id` que el backend va a rechazar con 404 cortaría el lote entero. Lo que queda
 * sin ninguna plantilla válida lo frena `validateBulkAssignment`.
 */
export function patternGroups(
  pattern: Readonly<Record<Weekday, string>>,
  templates: readonly ShiftTemplate[],
): ShiftPatternGroup[] {
  const groups = new Map<string, ShiftPatternGroup>();

  for (const day of WEEKDAY_ORDER) {
    const templateId = pattern[day];
    if (templateId === NO_SHIFT_VALUE) continue;

    const found = groups.get(templateId);
    if (found !== undefined) {
      found.weekdays.push(day);
      continue;
    }

    const template = templates.find((it) => it.id === templateId);
    if (template === undefined) continue;
    groups.set(templateId, { template, weekdays: [day] });
  }

  return [...groups.values()];
}

/** Cuántos días de la semana tienen turno elegido, tenga plantilla válida o no. */
export function patternDayCount(pattern: Readonly<Record<Weekday, string>>): number {
  return WEEKDAY_ORDER.filter((day) => pattern[day] !== NO_SHIFT_VALUE).length;
}

/**
 * Lo que falta antes de salir a la red.
 *
 * Son las cuatro cosas sin las que el lote no significa nada: a quién, desde cuándo, hasta dónde y
 * qué jornada. Las reglas de la jornada en sí —entrada anterior a la salida, al menos un día— no se
 * revalidan: sale de una plantilla que el backend ya validó al crearla.
 *
 * **Solo hacia adelante**, igual que la propagación de T-035: asignarle un turno a una semana ya
 * pasada cambiaría lo que la gente ya trabajó, y es también la ventana que cuenta `agents_using`.
 *
 * El horario fuera de la operación de la campaña **no** se valida acá, igual que en la individual:
 * el backend no lo rechaza (`assign_shift` no mira la campaña), así que avisa y no bloquea. Ese
 * aviso es `bulkOperatingRangeWarning`.
 */
export function validateBulkAssignment(
  values: ShiftBulkAssignmentValues,
  templates: readonly ShiftTemplate[],
  today: IsoDate,
): ShiftBulkAssignmentErrors {
  const errors: ShiftBulkAssignmentErrors = {};

  if (values.agentIds.length === 0) {
    errors.agentIds = "Hay que elegir al menos un agente";
  }

  if (values.from === "") {
    errors.from = "Hay que elegir desde qué fecha se asigna";
  } else if (values.from < today) {
    // Comparación de texto: dos fechas ISO se ordenan igual como cadenas que como fechas.
    errors.from = "No se puede asignar hacia atrás: elegí hoy o una fecha posterior";
  }

  if (!Number.isInteger(values.weeks) || values.weeks < 1 || values.weeks > MAX_BULK_WEEKS) {
    errors.weeks = `Elegí entre 1 y ${MAX_BULK_WEEKS} semanas`;
  }

  if (patternGroups(values.pattern, templates).length === 0) {
    errors.pattern = "Hay que elegir el turno de al menos un día";
  }

  return errors;
}

/**
 * El aviso de los turnos del patrón que se salen del horario operativo de la campaña, o `null`.
 *
 * **Avisa y no bloquea**, por el mismo motivo que en la asignación individual: el backend guarda la
 * jornada igual, así que lo que el aviso dice es que esas semanas van a quedar con franjas fuera de
 * la operación, que es una decisión de Planeación y no un error.
 *
 * Se mira el turno y no el día: una plantilla fuera del horario lo está en todos los días en los que
 * el patrón la use, así que nombrarla una vez dice todo lo que hay que decir.
 */
export function bulkOperatingRangeWarning(
  groups: readonly ShiftPatternGroup[],
  range: OperatingRange | null,
): string | null {
  if (range === null) return null;

  const outside = groups.filter(
    (group) =>
      minutesOf(group.template.start) < minutesOf(range.operatingStart) ||
      minutesOf(group.template.end) > minutesOf(range.operatingEnd),
  );
  if (outside.length === 0) return null;

  const names = outside.map(
    (group) => `${group.template.name} (${group.template.start}–${group.template.end})`,
  );
  const list =
    names.length === 1
      ? names[0]
      : `${names.slice(0, -1).join(", ")} y ${names[names.length - 1]}`;

  return (
    `${list} ${agree(names.length, "se sale", "se salen")} de la operación de ${range.campaignName} ` +
    `(${range.operatingStart} a ${range.operatingEnd}). El lote se manda igual: esas semanas van a ` +
    `quedar con franjas fuera del horario de la campaña.`
  );
}

/** Los lunes de las semanas que abarca el lote, desde el de la fecha elegida. */
export function bulkWeekStarts(from: IsoDate, weeks: number): IsoDate[] {
  // `addWeeks` no muta su argumento, así que el mismo lunes sirve de ancla para todo el rango.
  const monday = parseISODate(weekStartOf(from));
  return Array.from({ length: weeks }, (_, offset) => toISODate(addWeeks(monday, offset)));
}

/**
 * Las horas que el patrón le deja a cada agente en una semana completa, o `null` si alguna jornada
 * no se puede derivar.
 *
 * Por agente y no por lote: es la cifra que se compara contra las horas contratadas, y sumar las de
 * veinte agentes daría un número que no se compara con nada. Es la semana completa: la primera puede
 * entrar recortada si `from` cae en mitad de semana, y eso lo dice el rango, no esta cuenta. `null`
 * es la plantilla con la salida antes de la entrada, que el esquema de la respuesta no revalida.
 */
export function bulkWeeklyHours(groups: readonly ShiftPatternGroup[]): number | null {
  let minutes = 0;

  for (const group of groups) {
    const duration = shiftTemplateDurationMinutes(group.template);
    if (duration === null) return null;
    minutes += duration * group.weekdays.length;
  }

  return minutes / MINUTES_PER_HOUR;
}

/**
 * El cuerpo de una de las llamadas del lote: una jornada del patrón sobre una semana.
 *
 * El rango viene recortado por `propagationRangeOf` y abarca hasta el domingo aunque el patrón no
 * programe el domingo: el rango es la ventana donde buscar los días, y cuáles se escriben lo dice
 * `weekdays`.
 *
 * `template_id` siempre viaja: en la masiva la jornada sale de la biblioteca y no se tipea a mano,
 * así que no hay asignación sin trazar. De ese id sale el conteo `agents_using` de la biblioteca.
 */
export function buildBulkAssignmentInput(
  group: ShiftPatternGroup,
  range: PropagationRange,
  agentIds: readonly string[],
): ShiftAssignmentInput {
  return {
    agent_ids: [...agentIds],
    template_id: group.template.id,
    start: group.template.start,
    end: group.template.end,
    weekdays: [...group.weekdays],
    start_date: range.startDate,
    end_date: range.endDate,
  };
}
