// Búsqueda, filtro, orden y columnas derivadas de la biblioteca de turnos (T-031).
//
// Todo se resuelve **en cliente**: `GET /turnos` no acepta ningún parámetro —devuelve el catálogo
// entero, deshabilitadas incluidas (`ops_shift_templates.py:35`)— así que el estado y el texto se
// aplican sobre esa respuesta. Mismo reparto que el catálogo de actividades, y por el mismo motivo:
// lo que el endpoint no filtra, lo filtra quien pinta la lista.
//
// **No hay filtro por campaña.** La plantilla de turno no tiene `campaign_id` ni en el contrato
// (`ANEXO-A-T005-CONTRATO-API.md` §1: "sin alcance por campaña") ni en el backend
// (`ShiftTemplateOut` es auditoría + `start` + `end` + `weekdays`). El ítem del desglose de T-031
// que lo pide necesita primero ese campo; inventar el filtro acá escondería plantillas sin motivo.

import { WEEKDAY_ORDER, WEEKDAY_SHORT_LABELS } from "@/lib/utils/constants";

import { MINUTES_PER_HOUR, minutesOf } from "../engine/time";
import type { Weekday } from "../types/primitives";
import type { ShiftTemplate } from "../types/shift";
import { normalizeSearchText } from "./agentsFilters";

/**
 * El estado por el que se filtra la biblioteca.
 *
 * `"all"` no es un valor de `is_enabled`: significa "sin filtro". Son los mismos tres del catálogo
 * de actividades y con el mismo vocabulario, porque es la misma pregunta sobre otro catálogo.
 */
export type ShiftTemplateStatusFilter = "enabled" | "disabled" | "all";

/** Activas: son las que se pueden asignar. La inactiva se conserva por los turnos ya programados. */
export const DEFAULT_SHIFT_TEMPLATE_STATUS_FILTER: ShiftTemplateStatusFilter = "enabled";

// En el orden en que se ofrecen: el por omisión primero y "todas" al final, que es el que amplía.
export const SHIFT_TEMPLATE_STATUS_FILTERS: readonly ShiftTemplateStatusFilter[] = [
  "enabled",
  "disabled",
  "all",
];

export const SHIFT_TEMPLATE_STATUS_FILTER_LABELS: Record<ShiftTemplateStatusFilter, string> = {
  enabled: "Activas",
  disabled: "Inactivas",
  all: "Todas",
};

export function isShiftTemplateStatusFilter(
  value: string | null,
): value is ShiftTemplateStatusFilter {
  return value !== null && (SHIFT_TEMPLATE_STATUS_FILTERS as readonly string[]).includes(value);
}

export interface ShiftTemplateClientFilters {
  /** Texto libre, ya recortado. Vacío es "sin búsqueda". */
  query: string;
  status: ShiftTemplateStatusFilter;
}

/**
 * Si la plantilla responde a la búsqueda.
 *
 * Solo por nombre: es lo único que Planeación conoce de una plantilla. El `id` lo genera el backend
 * y nadie lo tipea, y la hora se encuentra mirando la columna, no escribiéndola.
 *
 * `needle` llega ya normalizado para no repetir la normalización en cada fila.
 */
export function matchesShiftTemplateSearch(template: ShiftTemplate, needle: string): boolean {
  return normalizeSearchText(template.name).includes(needle);
}

/**
 * La biblioteca filtrada por los dos criterios, que se combinan: una plantilla tiene que cumplir con
 * los dos.
 *
 * Sin filtros devuelve la misma referencia que recibió, no una copia: así el `useMemo` de la vista
 * no invalida el orden cuando no hay nada que filtrar.
 */
export function filterShiftTemplates(
  templates: readonly ShiftTemplate[],
  { query, status }: ShiftTemplateClientFilters,
): readonly ShiftTemplate[] {
  const needle = normalizeSearchText(query.trim());
  if (needle === "" && status === "all") return templates;

  return templates.filter((template) => {
    if (status !== "all" && template.is_enabled !== (status === "enabled")) return false;
    return needle === "" || matchesShiftTemplateSearch(template, needle);
  });
}

// Iguala acentos y mayúsculas, y ordena "Turno 2" antes que "Turno 10". Se declara acá y no se
// importa del catálogo de actividades porque el de allá es privado de ese módulo, y compartirlo
// ataría el orden de dos tablas que no tienen por qué cambiar juntas (T-001 §1.2).
const collator = new Intl.Collator("es", { sensitivity: "base", numeric: true });

/**
 * La biblioteca por nombre.
 *
 * `GET /turnos` ya la devuelve ordenada así (`models/ops_catalog.py`), y ordenar de nuevo acá no es
 * trabajo repetido: deja a la tabla sin depender del orden del arreglo que quedó en la caché, que es
 * lo que cambia cuando una fila se actualiza tras un alta o una baja de circulación.
 */
export function sortShiftTemplatesByName(templates: readonly ShiftTemplate[]): ShiftTemplate[] {
  return [...templates].sort((a, b) => collator.compare(a.name, b.name));
}

/**
 * La duración de la jornada en minutos, derivada de la entrada y la salida.
 *
 * **No se almacena a propósito** (`types/shift.ts`): guardar el derivado al lado de su origen son
 * dos fuentes de verdad que pueden contradecirse.
 *
 * Devuelve `null` si la salida no es posterior a la entrada. El backend ya lo impide al crear
 * (`ShiftTemplateCreate.check_shift_range`) y el turno nunca cruza la medianoche, pero el esquema
 * `zod` de la respuesta no lo revalida: ante un registro así, lo honesto es no mostrar una duración
 * inventada. Un turno nocturno necesita antes una decisión de producto, no una resta con signo.
 *
 * También devuelve `null` con una hora vacía o a medio tipear, que es lo que hace que el formulario
 * del alta (T-032) pueda llamarla en cada tecla: `minutesOf("")` es `NaN` y ninguna comparación con
 * `NaN` es cierta.
 *
 * Pide la forma y no la entidad —`start` y `end` es todo lo que lee— para que el formulario le pase
 * sus valores a medio llenar sin tener que fingir una `ShiftTemplate` con id y auditoría inventados.
 */
export function shiftTemplateDurationMinutes(shift: Pick<ShiftTemplate, "start" | "end">): number | null {
  const minutes = minutesOf(shift.end) - minutesOf(shift.start);
  return minutes > 0 ? minutes : null;
}

/**
 * La duración como se lee en la tabla: "8 h", "7 h 30 min", "45 min".
 *
 * La hora se omite cuando es cero y los minutos cuando son cero, así la jornada redonda —que es la
 * mayoría— se lee de un vistazo en vez de como "8 h 0 min".
 */
export function formatShiftDuration(minutes: number): string {
  const hours = Math.floor(minutes / MINUTES_PER_HOUR);
  const rest = minutes % MINUTES_PER_HOUR;

  if (hours === 0) return `${rest} min`;
  if (rest === 0) return `${hours} h`;
  return `${hours} h ${rest} min`;
}

/**
 * Los días de programación en orden de semana, con la inicial de cada uno: "L M X J V".
 *
 * El arreglo llega en el orden en que lo guardó el backend, que no tiene por qué ser el de la
 * semana: se reordena acá para que dos plantillas con los mismos días se vean iguales. El nombre
 * completo va en el `title` de la celda, que es donde una inicial sola no alcanza.
 */
export function shiftWeekdaysInOrder(weekdays: readonly Weekday[]): Weekday[] {
  return WEEKDAY_ORDER.filter((day) => weekdays.includes(day));
}

export function formatShiftWeekdayInitials(weekdays: readonly Weekday[]): string {
  return shiftWeekdaysInOrder(weekdays)
    .map((day) => WEEKDAY_SHORT_LABELS[day])
    .join(" ");
}
