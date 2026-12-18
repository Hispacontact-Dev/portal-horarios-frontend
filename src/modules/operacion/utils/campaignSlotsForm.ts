// Lógica pura de la configuración de franjas de una campaña (T-028): qué rango e intervalo son
// válidos, cuántas columnas dejan y qué arrastra el cambio para lo ya programado.
//
// Va acá y no en el hook por la misma razón que `activityForm.ts` y `absenceStatusForm.ts`: son
// reglas que se prueban con valores, sin montar React ni tocar la red. El hook
// (`useCampaignSlotsForm`) les pone estado y envío.
//
// **La cuenta de franjas no se rehace acá**: la trae `engine/slots.ts`, que es el mismo motor que
// va a armar las columnas de la grilla (T-050). Si las dos cuentas vivieran separadas, el
// formulario podría prometer 27 columnas y la grilla pintar 26.

import { durationMinutes, slotCount } from "../engine/slots";
import { minutesOf } from "../engine/time";
import type { Campaign, CampaignUpdate } from "../types/campaign";
import { timeOfDaySchema, type SlotMinutes, type TimeOfDay } from "../types/primitives";

/**
 * Los valores del formulario: los tres campos de la campaña que definen la grilla.
 *
 * El `name` de la campaña no está acá a propósito. Viaja en el mismo `PUT /campanas/{id}`, pero
 * renombrar una campaña no tiene nada que ver con sus franjas y mezclarlo haría que un cambio de
 * horario pidiera confirmar efectos sobre la programación que el nombre no tiene.
 */
export interface CampaignSlotsFormValues {
  operating_start: TimeOfDay;
  operating_end: TimeOfDay;
  slot_minutes: SlotMinutes;
}

export type CampaignSlotsFormField = keyof CampaignSlotsFormValues;

/** Un mensaje por campo con problema. Un campo sin entrada es un campo sin error. */
export type CampaignSlotsFormErrors = Partial<Record<CampaignSlotsFormField, string>>;

/**
 * Las granularidades que el formulario ofrece (desglose de T-028, ítem 1).
 *
 * Es **más estricto que el contrato**: `slotMinutesSchema` y el backend
 * (`slot_minutes: int = Field(gt=0)`) aceptan cualquier entero positivo, y C-10 —qué
 * granularidades se admiten— sigue abierta. Restringir acá no la cierra ni rompe nada que el
 * backend permita: solo deja de ofrecer un intervalo que nadie pidió y con el que la grilla no se
 * podría leer.
 */
export const SLOT_MINUTES_OPTIONS: readonly SlotMinutes[] = [15, 30, 60];

/**
 * El valor por omisión de la operación (desglose de T-028, ítem 2): 07:00–20:30 cada 30 minutos.
 *
 * Es con el que siembran el backend (`ops_seed_service.py:82`) y el mock. Acá se informa, no se
 * aplica: el alta de campañas no existe todavía en el módulo, así que no hay dónde ponerlo.
 */
export const DEFAULT_CAMPAIGN_SLOTS: CampaignSlotsFormValues = {
  operating_start: "07:00",
  operating_end: "20:30",
  slot_minutes: 30,
};

/** El texto exacto del 422 del backend (`InvalidOperatingRangeError`), para decir lo mismo acá. */
export const INVALID_RANGE_MESSAGE = "La hora de apertura debe ser anterior a la de cierre";

const MISSING_TIME_MESSAGE = "Hay que indicar una hora en formato de 24 horas";
const NO_SLOTS_MESSAGE = "Con ese intervalo no entra ninguna franja completa en el rango";
const UNSUPPORTED_SLOT_MESSAGE = "El intervalo tiene que ser de 15, 30 o 60 minutos";

/**
 * Si el texto es una hora del día del contrato.
 *
 * Hace falta porque `<input type="time">` devuelve `""` cuando el campo se vacía, y `minutesOf("")`
 * da `NaN`, que contamina en silencio todas las cuentas de abajo. Se valida con el esquema del
 * contrato y no con un regex propio: el formato de la hora se decide en un solo lugar.
 */
function isTimeOfDay(value: string): value is TimeOfDay {
  return timeOfDaySchema.safeParse(value).success;
}

export function valuesFromCampaign(campaign: Campaign): CampaignSlotsFormValues {
  return {
    operating_start: campaign.operating_start,
    operating_end: campaign.operating_end,
    slot_minutes: campaign.slot_minutes,
  };
}

export function hasCampaignSlotsChanges(
  values: CampaignSlotsFormValues,
  campaign: Campaign,
): boolean {
  return (
    values.operating_start !== campaign.operating_start ||
    values.operating_end !== campaign.operating_end ||
    values.slot_minutes !== campaign.slot_minutes
  );
}

/**
 * Lo que falta o está mal, por campo.
 *
 * El orden es el del backend: primero que las dos horas existan, después que la apertura sea
 * anterior al cierre y recién ahí que el intervalo deje alguna franja. Con la apertura después del
 * cierre no hay franjas que contar, así que seguir sería inventar un segundo error del mismo
 * problema.
 *
 * Recibe la campaña para **dejar pasar el intervalo que ya está guardado** aunque no sea uno de los
 * tres que se ofrecen: el contrato acepta cualquier entero positivo, así que una campaña puede tener
 * 45 minutos de antes, y rechazarla obligaría a cambiar el intervalo para poder corregir el horario.
 * Lo que no se puede es *elegir* un valor nuevo fuera de la lista.
 */
export function validateCampaignSlotsForm(
  values: CampaignSlotsFormValues,
  campaign: Campaign,
): CampaignSlotsFormErrors {
  const errors: CampaignSlotsFormErrors = {};
  const start = values.operating_start;
  const end = values.operating_end;

  if (!isTimeOfDay(start)) errors.operating_start = MISSING_TIME_MESSAGE;
  if (!isTimeOfDay(end)) errors.operating_end = MISSING_TIME_MESSAGE;
  if (!isTimeOfDay(start) || !isTimeOfDay(end)) return errors;

  if (minutesOf(start) >= minutesOf(end)) {
    // Cuelga del cierre y no de la apertura: es el campo que se suele estar tocando, y señalar la
    // apertura mandaría a corregir lo que probablemente está bien.
    errors.operating_end = INVALID_RANGE_MESSAGE;
    return errors;
  }

  if (
    values.slot_minutes !== campaign.slot_minutes &&
    !SLOT_MINUTES_OPTIONS.includes(values.slot_minutes)
  ) {
    errors.slot_minutes = UNSUPPORTED_SLOT_MESSAGE;
    return errors;
  }

  if (slotCount({ start, end }, values.slot_minutes) === 0) {
    errors.slot_minutes = NO_SLOTS_MESSAGE;
  }

  return errors;
}

export interface CampaignSlotsSummary {
  /** Cuántas columnas tendría la grilla de la campaña con estos valores. */
  slots: number;
  /**
   * Los minutos del final que no completan una franja y quedan fuera de la grilla.
   *
   * No es un detalle: `slotCount` cuenta solo franjas completas, así que 07:00–20:30 con franjas de
   * 60 deja 13 columnas y media hora que no se va a poder programar.
   */
  leftoverMinutes: number;
}

/**
 * Qué deja el rango con ese intervalo, para mostrarlo mientras se elige.
 *
 * `null` cuando todavía no hay nada que contar: una hora a medio tipear, o la apertura en el cierre
 * o después. Devolver ceros diría "no entra ninguna franja", que es un problema distinto y tiene su
 * propio mensaje.
 */
export function campaignSlotsSummary(
  values: CampaignSlotsFormValues,
): CampaignSlotsSummary | null {
  const start = values.operating_start;
  const end = values.operating_end;
  if (!isTimeOfDay(start) || !isTimeOfDay(end)) return null;

  const range = { start, end };
  if (durationMinutes(range) <= 0) return null;

  const slots = slotCount(range, values.slot_minutes);
  return { slots, leftoverMinutes: durationMinutes(range) - slots * values.slot_minutes };
}

export interface CampaignSlotsImpact {
  /** El rango nuevo recorta el viejo: lo programado afuera se queda sin columna. */
  narrowsRange: boolean;
  /** Los bordes de las franjas se corren: tramos que caían en uno dejan de caer en uno. */
  movesGrid: boolean;
}

/**
 * Qué arrastra el cambio para lo que ya está programado (desglose de T-028, ítem 3).
 *
 * **No dice si hay semanas programadas, porque no hay forma de saberlo**: ni `GET /semanas` ni
 * `GET /programacion` listan las semanas con datos, las dos exigen un lunes concreto. Lo que se
 * deriva acá es la consecuencia, que sí es verificable: el backend valida los tramos al **guardar**
 * y no al leer (`ops_program_service.py:_check_segment_ranges`), así que un tramo que quede fuera
 * del rango o desalineado se sigue devolviendo en la lectura y hace fallar con 422 el próximo
 * guardado de ese día.
 *
 * `movesGrid` sale de la cuenta de alineación del backend, `(inicio - apertura) % franja == 0`. Un
 * borde viejo `apertura_vieja + k · franja_vieja` sigue alineado para **todo** `k` si y solo si la
 * apertura se movió un múltiplo de la franja nueva y la franja nueva divide a la vieja. De ahí dos
 * cosas que no son obvias: ampliar el rango hacia atrás también desalinea —mover 07:00 a 06:45 con
 * franjas de 30 deja fuera de la grilla todo lo que empezaba en punto—, y achicar el intervalo a
 * un divisor del anterior, de 30 a 15, es el único cambio de intervalo que conserva los bordes.
 */
export function campaignSlotsImpact(
  values: CampaignSlotsFormValues,
  campaign: Campaign,
): CampaignSlotsImpact {
  const narrowsRange =
    minutesOf(values.operating_start) > minutesOf(campaign.operating_start) ||
    minutesOf(values.operating_end) < minutesOf(campaign.operating_end);

  const startShift = minutesOf(campaign.operating_start) - minutesOf(values.operating_start);
  const movesGrid =
    startShift % values.slot_minutes !== 0 ||
    campaign.slot_minutes % values.slot_minutes !== 0;

  return { narrowsRange, movesGrid };
}

/**
 * El cuerpo del `PUT /campanas/{id}`, con los campos que cambiaron y nada más.
 *
 * Parcial y no completo aunque el contrato acepte los tres: así la entrada de auditoría del backend
 * registra lo que de verdad se tocó, mismo criterio que `buildActivityUpdate`.
 */
export function buildCampaignSlotsUpdate(
  values: CampaignSlotsFormValues,
  campaign: Campaign,
): CampaignUpdate {
  const changes: CampaignUpdate = {};

  if (values.operating_start !== campaign.operating_start) {
    changes.operating_start = values.operating_start;
  }
  if (values.operating_end !== campaign.operating_end) {
    changes.operating_end = values.operating_end;
  }
  if (values.slot_minutes !== campaign.slot_minutes) {
    changes.slot_minutes = values.slot_minutes;
  }

  return changes;
}

/**
 * De qué campo cuelga lo que contestó el servidor, o `null` si no es de ninguno.
 *
 * Solo reconoce el 422 del rango, que es el único error de campo que `PUT /campanas/{id}` devuelve
 * para esta pantalla: el 409 del nombre repetido no es alcanzable porque el nombre no viaja, y el
 * 404 de la campaña y el 403 del permiso no son de ningún campo.
 */
export function campaignSlotsFieldForServerMessage(
  message: string,
): CampaignSlotsFormField | null {
  return message.includes(INVALID_RANGE_MESSAGE) ? "operating_end" : null;
}
