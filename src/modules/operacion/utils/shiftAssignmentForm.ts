// Lógica pura de la asignación individual de un turno (T-036): qué se eligió, qué falta, cuántas
// horas deja la semana y qué contestó el lote.
//
// Mismo reparto que `shiftTemplateForm.ts`: acá las reglas que se prueban con valores, sin montar
// React ni tocar la red, y en `useShiftAssignmentForm` el estado y el envío.
//
// **Una semana por envío.** `POST /asignaciones-turno` recibe `start_date` y `end_date`, pero el
// panel manda siempre el lunes y el domingo de la semana elegida: el rango libre de fechas es de la
// asignación masiva (T-037). De esa decisión sale la cuenta de horas, que no necesita las fechas:
// en una sola semana cada día elegido ocurre exactamente una vez, así que las horas de la semana
// son la duración de la jornada por la cantidad de días marcados.
//
// **No hay plantilla en el payload.** El turno asignado se guarda por agente y día (`start`, `end`),
// no como referencia a la plantilla (`schemas/ops_shift.py` del backend): la biblioteca es de dónde
// se copian las horas, no una clave foránea. Por eso elegir un turno y tipearlo a mano terminan en
// el mismo cuerpo.

import { WEEKDAY_LABELS, WEEKDAY_ORDER } from "@/lib/utils/constants";
import { addDays, parseISODate, toISODate, weekdayOf } from "@/lib/utils/week";

import { DAYS_PER_WEEK } from "../engine/week";
import { minutesOf } from "../engine/time";
import type { IsoDate, Weekday } from "../types/primitives";
import type {
  ShiftAssignmentInput,
  ShiftAssignmentResult,
  ShiftTemplate,
  ShiftTemplateCreate,
} from "../types/shift";
import { formatOpsDayLabel } from "./format";
import {
  buildShiftTemplateCreate,
  isTimeOfDay,
  shiftTemplateNameError,
  type OperatingRange,
} from "./shiftTemplateForm";
import { shiftTemplateDurationMinutes } from "./shiftTemplatesFilters";

const MINUTES_PER_HOUR = 60;

/**
 * Los valores del panel.
 *
 * La semana **no** está acá: la resuelve `useWeekNavigation` en el panel, que es el mismo selector
 * que usan las otras pantallas del módulo, y entra recién al armar el cuerpo. Tenerla también en
 * estos valores dejaría dos lunes que se pueden contradecir.
 *
 * `templateId` es de dónde salieron las horas, no un dato que viaje: el cuerpo lleva `start` y `end`
 * (ver la cabecera). Sirve para que el selector muestre qué turno está elegido y para saber cuándo
 * dejó de estarlo porque alguien editó la hora a mano.
 */
export interface ShiftAssignmentFormValues {
  /** La plantilla de la que se copiaron las horas, o `""` si la jornada se tipeó a mano. */
  templateId: string;
  start: string;
  end: string;
  weekdays: readonly Weekday[];
  /**
   * La jornada a medida además se guarda en la biblioteca (T-033).
   *
   * Solo tiene sentido con `templateId` en `""`: una jornada que ya salió de una plantilla no se
   * vuelve a guardar. Son dos llamadas —`POST /turnos` y después `POST /asignaciones-turno` con el
   * id nuevo—, porque el backend no tiene ninguna que haga las dos cosas.
   */
  saveAsTemplate: boolean;
  /** El nombre de esa plantilla. Solo se valida y solo viaja con `saveAsTemplate` en `true`. */
  templateName: string;
}

export type ShiftAssignmentFormField = keyof ShiftAssignmentFormValues;

/** Un mensaje por campo con problema. Un campo sin entrada es un campo sin error. */
export type ShiftAssignmentFormErrors = Partial<Record<ShiftAssignmentFormField, string>>;

export interface ValidateShiftAssignmentOptions {
  /**
   * La biblioteca ya cargada, para avisar del nombre repetido antes de salir a la red.
   *
   * Es un adelanto del 409, no un reemplazo: entre dos pestañas la biblioteca cargada puede estar
   * vieja, y ahí la última palabra la tiene el servidor.
   */
  siblings: readonly ShiftTemplate[];
}

/**
 * Con qué valores nace el panel.
 *
 * Sin turno elegido y sin horas: la jornada del agente es lo que se viene a decidir, y precargarla
 * con la primera plantilla de la biblioteca asignaría un turno que nadie eligió. Los días sí
 * arrancan de lunes a viernes, que es la semana laboral corriente, igual que el alta de T-032.
 */
export const EMPTY_SHIFT_ASSIGNMENT_FORM_VALUES: ShiftAssignmentFormValues = {
  templateId: "",
  start: "",
  end: "",
  weekdays: ["monday", "tuesday", "wednesday", "thursday", "friday"],
  // Desmarcado: el caso que T-033 viene a cubrir es el turno que **no** entra a la biblioteca
  // ("un turno personalizado no ensucia la biblioteca"), así que guardarlo es lo que se pide a
  // propósito, no lo que pasa por omisión.
  saveAsTemplate: false,
  templateName: "",
};

/**
 * Lo que falta o está mal antes de salir a la red.
 *
 * Las mismas tres reglas duras que impone el backend (`ShiftAssignmentInput` en
 * `schemas/ops_shift.py`): entrada y salida válidas, entrada anterior a la salida y al menos un día.
 * Adelantarlas acá evita un 422 que no diría más de lo que ya se sabe.
 *
 * El horario fuera de la operación de la campaña **no** se valida: el backend lo acepta, así que acá
 * avisa (ver `assignmentOperatingRangeWarning`). Las horas contratadas tampoco: ver
 * `contractedHoursNotice`.
 *
 * Con "guardar como plantilla" marcado se agrega el nombre, con las mismas reglas que el alta de la
 * biblioteca: son el mismo `POST /turnos`. Se reusan de `shiftTemplateForm` en vez de copiarlas
 * para que el largo máximo y el criterio de nombre repetido no puedan quedar distintos en las dos
 * pantallas que crean plantillas.
 */
export function validateShiftAssignmentForm(
  values: ShiftAssignmentFormValues,
  { siblings }: ValidateShiftAssignmentOptions,
): ShiftAssignmentFormErrors {
  const errors: ShiftAssignmentFormErrors = {};

  if (values.saveAsTemplate) {
    // El `if` y no una asignación directa: `errors.templateName = undefined` deja la clave puesta, y
    // quien cuenta los errores con `Object.keys` leería un formulario incompleto.
    const nameError = shiftTemplateNameError(values.templateName, siblings);
    if (nameError !== null) errors.templateName = nameError;
  }

  if (!isTimeOfDay(values.start)) {
    errors.start = "La hora de entrada es obligatoria";
  }

  if (!isTimeOfDay(values.end)) {
    errors.end = "La hora de salida es obligatoria";
  }

  // Solo tiene sentido comparar dos horas válidas: con una vacía, el mensaje que corresponde es el
  // de "falta", no el del orden.
  if (
    errors.start === undefined &&
    errors.end === undefined &&
    minutesOf(values.start) >= minutesOf(values.end)
  ) {
    // Cuelga de la salida, que es el campo que se corrige: la entrada ya la eligió quien tipea.
    errors.end = "La salida tiene que ser posterior a la entrada";
  }

  if (values.weekdays.length === 0) {
    errors.weekdays = "Hay que elegir al menos un día de programación";
  }

  return errors;
}

/**
 * Las horas que la semana le deja al agente, o `null` mientras la jornada esté incompleta.
 *
 * Es la duración por la cantidad de días marcados, y eso alcanza porque el panel manda una sola
 * semana (ver la cabecera). Con un rango de varias semanas habría que contar las fechas.
 */
export function assignmentWeeklyHours(values: ShiftAssignmentFormValues): number | null {
  const duration = shiftTemplateDurationMinutes(values);
  if (duration === null) return null;
  return (duration * values.weekdays.length) / MINUTES_PER_HOUR;
}

/** Las horas como las escribe el maestro de agentes: un decimal. */
export function formatHours(hours: number): string {
  return `${hours.toFixed(1)} h`;
}

/**
 * El aviso de la diferencia contra las horas contratadas, o `null` si coinciden o si la jornada
 * todavía no está completa.
 *
 * **Avisa y no bloquea.** `weekly_contracted_hours` es el contrato del agente, no un tope que el
 * backend valide: una semana atípica —una capacitación, una licencia a mitad de semana, un refuerzo
 * acordado— es justo lo que Planeación viene a cargar. Quien mira la pantalla sabe si esa semana es
 * una excepción; el panel se limita a que no se le pase sin darse cuenta.
 */
export function contractedHoursNotice(
  values: ShiftAssignmentFormValues,
  weeklyContractedHours: number,
): string | null {
  const hours = assignmentWeeklyHours(values);
  if (hours === null) return null;

  const difference = hours - weeklyContractedHours;
  if (difference === 0) return null;

  return difference > 0
    ? `Esta semana le deja ${formatHours(hours)} y su contrato es de ` +
        `${formatHours(weeklyContractedHours)}: ${formatHours(difference)} de más.`
    : `Esta semana le deja ${formatHours(hours)} de las ` +
        `${formatHours(weeklyContractedHours)} contratadas: faltan ${formatHours(-difference)}.`;
}

/**
 * El aviso cuando la jornada se sale del horario operativo de la campaña, o `null`.
 *
 * **La copia no es la de `operatingRangeWarning`**, y la diferencia no es de estilo: ahí el turno es
 * una plantilla sin campaña, que vale para todas y por eso la campaña activa informa sin mandar.
 * Acá el turno se le asigna a un agente que **sí** pertenece a una campaña, así que la jornada de
 * esa campaña es la suya.
 *
 * Aun así avisa y no bloquea, y tampoco promete que el servidor lo vaya a rechazar:
 * `ops_schedule_service.assign_shift` **no mira la campaña**. Sus únicos motivos de salteo son el
 * agente inexistente, el inactivo y el día de descanso, así que esta jornada se guarda tal cual. Lo
 * que el aviso dice es que la programación de esa semana va a tener franjas fuera de la operación,
 * que es una decisión de Planeación y no un error.
 */
export function assignmentOperatingRangeWarning(
  values: ShiftAssignmentFormValues,
  range: OperatingRange | null,
): string | null {
  if (range === null) return null;
  if (!isTimeOfDay(values.start) || !isTimeOfDay(values.end)) return null;

  const outsideStart = minutesOf(values.start) < minutesOf(range.operatingStart);
  const outsideEnd = minutesOf(values.end) > minutesOf(range.operatingEnd);
  if (!outsideStart && !outsideEnd) return null;

  return (
    `Esta jornada se sale de la operación de ${range.campaignName} ` +
    `(${range.operatingStart} a ${range.operatingEnd}). Se asigna igual: la semana va a quedar con ` +
    `franjas fuera del horario de la campaña.`
  );
}

/**
 * El aviso de los días marcados en los que el agente descansa, o `null` si no se pisa ninguno.
 *
 * **Avisa y no bloquea**, porque no hay nada que arreglar: el descanso le gana al turno (brief §7) y
 * el resto de la semana se asigna igual. Lo que evita es la sorpresa: hoy esos días se descubren
 * recién en el resultado, donde `assign_shift` los devuelve en `skipped`, después de haber mandado.
 *
 * Con **todos** los días marcados en descanso el texto cambia de tono: ahí el envío no va a escribir
 * nada, y decir "esos días no se van a asignar" dejaría creer que algún otro sí.
 *
 * Toma fechas y no días de la semana porque es lo que devuelve `GET /descansos`; la conversión a día
 * vive acá, que es donde está la regla.
 */
export function assignmentRestDaysWarning(
  values: ShiftAssignmentFormValues,
  restDates: readonly IsoDate[],
): string | null {
  const resting = new Set(restDates.map((date) => weekdayOf(date)));
  const clash = WEEKDAY_ORDER.filter((day) => values.weekdays.includes(day) && resting.has(day));
  if (clash.length === 0) return null;

  if (clash.length === values.weekdays.length) {
    return (
      `Todos los días marcados son de descanso (${formatWeekdayList(clash)}): ` +
      `el descanso le gana al turno, así que este envío no va a asignar ninguno.`
    );
  }

  return (
    `Descansa el ${formatWeekdayList(clash)}: esos días no se van a asignar porque el descanso le ` +
    `gana al turno. El resto de los días marcados sí.`
  );
}

/**
 * El cuerpo de `POST /turnos` para el "guardar como plantilla", armado con la jornada del panel.
 *
 * Es el mismo `buildShiftTemplateCreate` del alta de la biblioteca: lo único que cambia es de dónde
 * sale el nombre. No manda `breaks` ni `campaign_id` —los dos son opcionales en el backend
 * (`ShiftTemplateCreate`)—, así que la plantilla nace sin descansos intradía y **global**, que es lo
 * que el panel puede prometer: su jornada no los tiene y la campaña del agente no es el alcance del
 * turno. Configurarlos es el alta de la biblioteca, no este atajo.
 */
export function buildTemplateFromAssignment(
  values: ShiftAssignmentFormValues,
): ShiftTemplateCreate {
  return buildShiftTemplateCreate({
    name: values.templateName,
    start: values.start,
    end: values.end,
    weekdays: values.weekdays,
  });
}

/** Los valores con las horas y los días copiados de una plantilla de la biblioteca. */
export function applyShiftTemplate(
  values: ShiftAssignmentFormValues,
  template: ShiftTemplate,
): ShiftAssignmentFormValues {
  return {
    ...values,
    templateId: template.id,
    start: template.start,
    end: template.end,
    weekdays: WEEKDAY_ORDER.filter((day) => template.weekdays.includes(day)),
  };
}

/**
 * El id que el selector tiene elegido, en la forma del contrato: `null` cuando es a medida.
 *
 * El formulario usa `""` para "ninguna plantilla" porque es lo que un `<select>` puede tener como
 * valor; el contrato usa `null`. La traducción vive acá y no en el componente.
 */
export function selectedTemplateId(values: ShiftAssignmentFormValues): string | null {
  return values.templateId === "" ? null : values.templateId;
}

/** El domingo de la semana que arranca en `weekStart`, que es el `end_date` del cuerpo. */
export function weekEndOf(weekStart: IsoDate): IsoDate {
  return toISODate(addDays(parseISODate(weekStart), DAYS_PER_WEEK - 1));
}

/**
 * El cuerpo que espera `POST /asignaciones-turno`, armado con valores ya validados.
 *
 * `agent_ids` con un solo elemento: lo individual y lo masivo son la misma llamada, y lo individual
 * es un lote de un agente (Anexo A §4).
 *
 * `templateId` entra por parámetro y no sale de `values` porque no siempre es el que el selector
 * muestra: con "guardar como plantilla" es el de la plantilla recién creada, que todavía no estaba
 * en los valores cuando se apretó el botón. `null` es el turno personalizado de T-033.
 */
export function buildShiftAssignmentInput(
  agentId: string,
  values: ShiftAssignmentFormValues,
  weekStart: IsoDate,
  templateId: string | null,
): ShiftAssignmentInput {
  return {
    agent_ids: [agentId],
    template_id: templateId,
    start: values.start,
    end: values.end,
    // En orden de semana y no en el que se fueron tocando, igual que el alta de la plantilla: el
    // backend rechaza repetidos pero no impone orden, y mandarlo ordenado hace que dos asignaciones
    // con los mismos días viajen igual.
    weekdays: WEEKDAY_ORDER.filter((day) => values.weekdays.includes(day)),
    start_date: weekStart,
    end_date: weekEndOf(weekStart),
  };
}

export interface ShiftAssignmentOutcome {
  /** El turno quedó asignado en al menos un día de la semana. Ver `shiftAssignmentOutcome`. */
  assigned: boolean;
  /** Los motivos que voltearon al agente entero, sin fecha (`skipped_date === null`). */
  agentReasons: readonly string[];
  /** Los días que quedaron afuera, ya escritos ("lunes 16/11/2026"), con su motivo. */
  skippedDays: readonly { dayLabel: string; reason: string }[];
}

/**
 * Lo que el lote contestó sobre este agente, separado en lo que lo voltea entero y lo que deja
 * afuera un día suelto.
 *
 * Son dos cosas distintas para quien mira: "el agente está inactivo" quiere decir que no se asignó
 * nada y hay que arreglar el maestro, y "descansa el martes" quiere decir que la semana entró menos
 * ese día y no hay nada que arreglar. El contrato las distingue con `skipped_date` en `null`
 * (Anexo A §4) y acá se conserva esa distinción en vez de aplanarlas en una lista de motivos.
 *
 * Filtra por `agent_id` aunque el lote sea de un agente: el contrato no promete que `skipped` venga
 * recortado a lo que se mandó, y leer motivos de otro agente sería peor que no leer ninguno.
 *
 * **`assigned` no es `assigned_agent_ids` a secas**, y la diferencia importa: el backend agrega al
 * agente a esa lista después de la transacción **sin mirar cuántos días escribió**
 * (`assigned.append(raw_id)` en `ops_schedule_service.assign_shift`), así que una semana en la que
 * todos los días elegidos eran descanso vuelve como asignada y con esos mismos días en `skipped`.
 * Decirle "quedó asignado" a eso sería mentir. Por eso se cruza con `requestedDays`: el panel manda
 * una sola semana, donde cada día elegido ocurre exactamente una vez, así que tantos días saltados
 * como días pedidos quiere decir que no se escribió ninguno.
 */
export function shiftAssignmentOutcome(
  result: ShiftAssignmentResult,
  agentId: string,
  requestedDays: number,
): ShiftAssignmentOutcome {
  const mine = result.skipped.filter((it) => it.agent_id === agentId);
  const skippedDayCount = mine.filter((it) => it.skipped_date !== null).length;

  return {
    assigned: result.assigned_agent_ids.includes(agentId) && skippedDayCount < requestedDays,
    agentReasons: mine.filter((it) => it.skipped_date === null).map((it) => it.reason),
    // `flatMap` y no `filter` + `map`: es lo que estrecha `skipped_date` a `IsoDate` sin escribir un
    // predicado de tipo para descartar el `null` que ya se descartó.
    skippedDays: mine.flatMap((it) =>
      it.skipped_date === null
        ? []
        : [{ dayLabel: formatOpsDayLabel(it.skipped_date), reason: it.reason }],
    ),
  };
}

/**
 * Los días marcados, escritos para el resumen del resultado: "lunes, martes y viernes".
 *
 * En minúscula: `WEEKDAY_LABELS` rotula controles —donde "Lunes" va capitalizado— y acá los días
 * caen en mitad de una oración, que en español no lleva mayúscula.
 */
export function formatWeekdayList(weekdays: readonly Weekday[]): string {
  const labels = WEEKDAY_ORDER.filter((day) => weekdays.includes(day)).map((day) =>
    WEEKDAY_LABELS[day].toLocaleLowerCase("es"),
  );
  if (labels.length <= 1) return labels.join("");
  return `${labels.slice(0, -1).join(", ")} y ${labels[labels.length - 1]}`;
}
