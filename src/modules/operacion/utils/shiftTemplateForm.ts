// Lógica pura del alta y la edición de un turno (T-032, T-035): qué se considera completo, cuándo
// el nombre ya está tomado y cuándo la jornada se sale del horario de la campaña que se está
// mirando.
//
// **El alta y la edición comparten estas reglas enteras**, porque el backend las impone a las dos
// igual (`ShiftTemplateCreate` y `ShiftTemplateUpdate` validan lo mismo en el servicio). Lo único
// que cambia es que al editar la plantilla no compite consigo misma por el nombre: de ahí el
// `excludeId`.
//
// Va acá y no en el hook por la misma razón que `absenceStatusForm.ts`: son reglas que se prueban
// con valores, sin montar React ni tocar la red. El hook (`useShiftTemplateForm`) les pone estado y
// envío.
//
// **La biblioteca es global, no por campaña.** `GET /turnos` no toma campaña y la plantilla no tiene
// `campaign_id`, así que un nombre tomado lo está para todo el módulo. Esa misma razón es la que
// convierte el chequeo contra el horario de la campaña en un aviso y no en un error: ver
// `operatingRangeWarning`.
//
// **Los descansos intradía del desglose de T-032 no están acá.** El backend los acepta (`breaks` en
// `ShiftTemplateCreate` / `ShiftTemplateUpdate`) y desde T-039 el módulo los **lee** —`breaks` en
// `shiftTemplateSchema`, que es de donde la grilla saca dónde cae el break y el almuerzo—, pero el
// formulario sigue sin controles para configurarlos: estos valores no los llevan y
// `buildShiftTemplateCreate` omite la clave, que en el backend es "sin descansos" al crear y
// "dejalos como están" al editar. Ahora sí es un control que falta en el formulario, y sigue siendo
// el pendiente de T-032. Mismo caso que `campaign_id`, que además ni se lee.

import { WEEKDAY_ORDER } from "@/lib/utils/constants";

import { minutesOf } from "../engine/time";
import { timeOfDaySchema, type Weekday } from "../types/primitives";
import type { ShiftTemplate, ShiftTemplateCreate } from "../types/shift";

/**
 * Los valores del formulario.
 *
 * La duración **no** está acá a propósito: se deriva de `start` y `end` (`types/shift.ts`), así que
 * no es un valor que se tipee sino uno que se muestra. `is_enabled` tampoco: el turno nace activo y
 * retirarlo de circulación es una acción propia de la fila (T-031).
 */
export interface ShiftTemplateFormValues {
  name: string;
  start: string;
  end: string;
  weekdays: readonly Weekday[];
}

export type ShiftTemplateFormField = keyof ShiftTemplateFormValues;

/** Un mensaje por campo con problema. Un campo sin entrada es un campo sin error. */
export type ShiftTemplateFormErrors = Partial<Record<ShiftTemplateFormField, string>>;

/** Lo que el backend acepta en `name` (`Field(min_length=1, max_length=100)`). */
export const MAX_SHIFT_TEMPLATE_NAME_LENGTH = 100;

/**
 * Con qué valores nace un turno.
 *
 * Los días arrancan de lunes a viernes, que es la semana laboral corriente; el fin de semana se
 * marca a mano. La entrada y la salida arrancan vacías en vez de precargadas con el horario de la
 * campaña: la plantilla sirve a todas, y un valor puesto de antemano se guarda sin que nadie lo
 * haya elegido.
 */
export const EMPTY_SHIFT_TEMPLATE_FORM_VALUES: ShiftTemplateFormValues = {
  name: "",
  start: "",
  end: "",
  weekdays: ["monday", "tuesday", "wednesday", "thursday", "friday"],
};

/**
 * Los valores del formulario cargados con una plantilla existente, para duplicarla (T-034).
 *
 * Copia la jornada y los días, **no** la identidad: `id`, `is_enabled` y la auditoría no son valores
 * del formulario, y por eso la copia nace como cualquier alta —activa, con su propio id y su propio
 * `created_at`—. Es lo que hace que sea una copia **independiente**: editar o desactivar el original
 * después no la toca, porque no hay ninguna referencia entre las dos.
 */
export function valuesFromShiftTemplate(
  template: ShiftTemplate,
  name: string,
): ShiftTemplateFormValues {
  return {
    name,
    start: template.start,
    end: template.end,
    weekdays: WEEKDAY_ORDER.filter((day) => template.weekdays.includes(day)),
  };
}

/** El sufijo con el que se propone el nombre de una copia. */
const COPY_SUFFIX = "copia";

/**
 * Un nombre libre para la copia: "Mañana (copia)", y si ese ya está tomado, "(copia 2)", "(copia 3)"…
 *
 * Se propone uno libre en vez de dejar que choque: duplicar es un atajo, y arrancar con el error del
 * nombre repetido puesto convertiría el atajo en un formulario a corregir. Igual es una propuesta y
 * no una decisión —el campo queda editable— y el 409 del servidor sigue teniendo la última palabra,
 * porque la biblioteca cargada puede estar vieja.
 *
 * Si el nombre no entra en el largo que acepta el backend, se recorta la base y no el sufijo: lo que
 * identifica a la copia es justamente el "(copia)".
 */
export function suggestedCopyName(
  sourceName: string,
  siblings: readonly ShiftTemplate[],
): string {
  const build = (attempt: number): string => {
    const suffix = attempt === 1 ? ` (${COPY_SUFFIX})` : ` (${COPY_SUFFIX} ${attempt})`;
    // `trimEnd` después del recorte: cortar en medio de un espacio dejaría "Nombre  (copia)".
    const base = sourceName
      .trim()
      .slice(0, MAX_SHIFT_TEMPLATE_NAME_LENGTH - suffix.length)
      .trimEnd();
    return `${base}${suffix}`;
  };

  // El tope es la cantidad de plantillas más una: con N nombres tomados, a lo sumo hay que probar
  // N + 1 veces para encontrar uno libre. Así el bucle termina siempre, sin un `while (true)`.
  for (let attempt = 1; attempt <= siblings.length + 1; attempt += 1) {
    const candidate = build(attempt);
    if (!siblings.some((it) => sameShiftTemplateName(it.name, candidate))) return candidate;
  }

  return build(siblings.length + 1);
}

/** Si el texto es una hora del contrato (`"HH:MM"`, 24 horas). Un campo vacío no lo es. */
export function isTimeOfDay(value: string): boolean {
  return timeOfDaySchema.safeParse(value).success;
}

/**
 * Si dos nombres de turno son el mismo para el backend.
 *
 * **Insensible a mayúsculas y sensible a tildes**, que es la collation del índice único de Mongo
 * (`{"locale": "es", "strength": 2}`, en `models/ops_catalog.py`): "Mañana" y "mañana" son el mismo
 * nombre, "Manana" es otro. El servicio además le hace `.strip()` antes de comparar, y de ahí el
 * `trim`.
 *
 * Mismo criterio que `sameStatusName`, y por la misma razón no usa `normalizeSearchText`: esa quita
 * las tildes, que sirve para buscar pero bloquearía un alta que el backend aceptaría.
 */
function sameShiftTemplateName(a: string, b: string): boolean {
  return a.trim().toLocaleLowerCase("es") === b.trim().toLocaleLowerCase("es");
}

/**
 * Lo que está mal en el nombre de una plantilla, o `null` si sirve.
 *
 * Está suelto del resto de la validación porque hay **tres** pantallas que lo necesitan con el mismo
 * criterio: el alta de la biblioteca (T-032), el "guardar como plantilla" del panel de asignación
 * (T-033) y la edición (T-035). Teniendo las reglas en un solo lugar, el largo máximo y el criterio
 * de nombre repetido no pueden quedar distintos entre las tres.
 */
export function shiftTemplateNameError(
  rawName: string,
  siblings: readonly ShiftTemplate[],
  excludeId?: string,
): string | null {
  const name = rawName.trim();
  if (name === "") return "El nombre del turno es obligatorio";
  if (name.length > MAX_SHIFT_TEMPLATE_NAME_LENGTH) {
    return `El nombre no puede pasar de ${MAX_SHIFT_TEMPLATE_NAME_LENGTH} caracteres`;
  }
  // La plantilla que se está editando no compite consigo misma: sin esto, guardar un cambio de
  // horario sin tocar el nombre daría "ya existe un turno con ese nombre", que es ella.
  if (siblings.some((it) => it.id !== excludeId && sameShiftTemplateName(it.name, name))) {
    return "Ya existe un turno con ese nombre";
  }
  return null;
}

export interface ValidateShiftTemplateOptions {
  /**
   * La biblioteca ya cargada, para avisar del nombre repetido sin ir a la red.
   *
   * Es un adelanto del 409, no un reemplazo: entre dos pestañas abiertas la biblioteca cargada puede
   * estar vieja, y ahí la última palabra la sigue teniendo el servidor.
   */
  siblings: readonly ShiftTemplate[];
  /** El id de la plantilla que se está editando, para que no choque con su propio nombre (T-035). */
  excludeId?: string;
}

/**
 * Lo que falta o está mal antes de salir a la red.
 *
 * Las tres reglas duras son las que el backend también impone: nombre con largo acotado
 * (`Field(min_length=1, max_length=100)`), al menos un día (`Field(min_length=1)`) y entrada
 * anterior a la salida (`check_shift_range`). Adelantarlas acá evita un 422 que no diría más de lo
 * que ya se sabe, y de paso cuelga cada mensaje del campo que lo causó.
 *
 * El horario de la campaña **no** se valida acá: no es un error, es un aviso
 * (`operatingRangeWarning`).
 */
export function validateShiftTemplateForm(
  values: ShiftTemplateFormValues,
  { siblings, excludeId }: ValidateShiftTemplateOptions,
): ShiftTemplateFormErrors {
  const errors: ShiftTemplateFormErrors = {};

  const nameError = shiftTemplateNameError(values.name, siblings, excludeId);
  if (nameError !== null) errors.name = nameError;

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

export interface OperatingRange {
  /** El nombre de la campaña activa, para nombrarla en el aviso. */
  campaignName: string;
  operatingStart: string;
  operatingEnd: string;
}

/**
 * El aviso cuando la jornada se sale del horario operativo de la campaña que se está mirando, o
 * `null` si entra o si todavía no hay con qué compararla.
 *
 * **Es un aviso y no un error**, y la razón es el modelo: la plantilla de turno no tiene
 * `campaign_id`, así que sirve a todas las campañas a la vez. La campaña activa es la que quien
 * configura tiene delante, no la dueña del turno, y dejarla vetar un horario válido para otra
 * campaña sería dejarla decidir sobre algo que no es suyo. Por eso informa y no bloquea, y por eso
 * el texto dice para quién vale el turno.
 */
export function operatingRangeWarning(
  values: ShiftTemplateFormValues,
  range: OperatingRange | null,
): string | null {
  if (range === null) return null;
  if (!isTimeOfDay(values.start) || !isTimeOfDay(values.end)) return null;

  const outsideStart = minutesOf(values.start) < minutesOf(range.operatingStart);
  const outsideEnd = minutesOf(values.end) > minutesOf(range.operatingEnd);
  if (!outsideStart && !outsideEnd) return null;

  return (
    `Este horario se sale de la operación de ${range.campaignName} ` +
    `(${range.operatingStart} a ${range.operatingEnd}). El turno se puede guardar igual: ` +
    `los turnos valen para todas las campañas.`
  );
}

/** El cuerpo que espera `POST /turnos`, armado con valores ya validados. */
export function buildShiftTemplateCreate(values: ShiftTemplateFormValues): ShiftTemplateCreate {
  return {
    name: values.name.trim(),
    start: values.start,
    end: values.end,
    // En orden de semana y no en el que se fueron tocando: el backend rechaza repetidos
    // (`check_unique_weekdays`) pero no impone orden, y mandarlo ordenado hace que dos turnos con
    // los mismos días se guarden igual.
    weekdays: WEEKDAY_ORDER.filter((day) => values.weekdays.includes(day)),
  };
}

/**
 * Si lo tipeado cambia la **jornada** de la plantilla, y no solo su nombre (T-035).
 *
 * El nombre queda afuera a propósito: es lo único que la edición puede cambiar sin que haya nada
 * que propagar, porque la asignación guarda horas y días literales y no el nombre del turno. Con
 * esto el formulario sabe cuándo ofrecer la propagación y cuándo decir que no hay nada que
 * reprogramar.
 */
export function shiftChangedFromTemplate(
  values: ShiftTemplateFormValues,
  template: ShiftTemplate,
): boolean {
  if (values.start !== template.start || values.end !== template.end) return true;
  // Comparación por contenido y en orden de semana: los dos lados ya vienen ordenados por
  // `valuesFromShiftTemplate` y `toggleWeekday`, pero la respuesta del servidor no promete orden.
  const current = WEEKDAY_ORDER.filter((day) => template.weekdays.includes(day));
  const next = WEEKDAY_ORDER.filter((day) => values.weekdays.includes(day));
  return current.length !== next.length || current.some((day, index) => day !== next[index]);
}

/**
 * Si el día está marcado.
 *
 * Pide sólo `weekdays` y no los valores enteros para que la asignación de turnos
 * (`shiftAssignmentForm.ts`) use estas dos funciones sin copiarlas: sus valores llevan los mismos
 * días con otros campos alrededor.
 */
export function hasWeekday(values: Pick<ShiftTemplateFormValues, "weekdays">, day: Weekday): boolean {
  return values.weekdays.includes(day);
}

/**
 * Los días con `day` agregado o quitado, en orden de semana.
 *
 * Devuelve la lista completa y no un `toggle` en su lugar porque los valores del formulario son
 * inmutables: el hook reemplaza el campo entero.
 */
export function toggleWeekday(
  values: Pick<ShiftTemplateFormValues, "weekdays">,
  day: Weekday,
): readonly Weekday[] {
  const next = hasWeekday(values, day)
    ? values.weekdays.filter((it) => it !== day)
    : [...values.weekdays, day];

  return WEEKDAY_ORDER.filter((it) => next.includes(it));
}

/**
 * A qué campo pertenece un error que contestó el backend.
 *
 * El backend manda el motivo como texto, sin nombre de campo, así que la única señal es el mensaje.
 * Acá hay uno solo que cuelga de un campo: el 409 del nombre repetido. El patrón busca "ese nombre"
 * para que dé igual si llega la copia del wrapper ("Ya existe una plantilla de turno con ese
 * nombre") o la del servicio.
 *
 * Lo que no coincide devuelve `null` y se muestra como error del formulario, no colgado de un campo
 * que quizá esté bien. Mismo recurso que `absenceStatusFormFieldForServerMessage`.
 */
export function shiftTemplateFormFieldForServerMessage(
  message: string,
): ShiftTemplateFormField | null {
  return /ese nombre/i.test(message) ? "name" : null;
}
