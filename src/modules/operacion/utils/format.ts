// Cómo se escriben fechas, días y franjas en la pantalla del módulo (T-010).
//
// Está acá y no en `engine/` porque no deriva nada: convierte un dato del contrato en texto para
// leer. `engine/` responde "qué franjas hay"; esto responde "cómo se escribe esa franja".
//
// No reemplaza `formatDayLabel` ni `formatDayKey` de `@/lib/utils/date`: ésos son del portal de
// Junta Directiva, con su propio formato ("Hoy · lunes, 3 nov"), y cambiarlos para que le sirvan a
// la grilla movería copy de un producto para acomodar al otro. Lo que sí se reutiliza es la zona
// horaria, que es una sola para todo el portal.

import { PORTAL_TIME_ZONE } from "@/lib/utils/date";

import type { IsoDate, Slot, TimeRange } from "../types/primitives";

// Mediodía UTC: una fecha suelta no trae hora, y a las 12:00Z cualquier offset del continente cae
// dentro del mismo día local, así que la etiqueta nunca se corre un día. Mismo criterio que
// `formatDayKey` del chasis.
function noonOf(date: IsoDate): Date {
  return new Date(`${date}T12:00:00Z`);
}

const weekdayFormat = new Intl.DateTimeFormat("es-CO", {
  timeZone: PORTAL_TIME_ZONE,
  weekday: "long",
});

// Año completo y no `dateStyle: "short"`, que en es-CO abrevia a "17/11/26" y queda ambiguo en una
// grilla que muestra tres semanas seguidas.
const dayMonthYearFormat = new Intl.DateTimeFormat("es-CO", {
  timeZone: PORTAL_TIME_ZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

/** El día de la semana en español: "lunes". */
export function formatOpsWeekday(date: IsoDate): string {
  return weekdayFormat.format(noonOf(date));
}

/** La fecha sola: "16/11/2026". */
export function formatOpsDate(date: IsoDate): string {
  return dayMonthYearFormat.format(noonOf(date));
}

/**
 * El encabezado de un día de la grilla: "lunes 16/11/2026".
 *
 * Se arma con los dos formateadores en vez de pedirle `weekday` y fecha al mismo, que en es-CO
 * intercala una coma ("lunes, 16/11/2026"). El separador acá es un espacio y nada más.
 */
export function formatOpsDayLabel(date: IsoDate): string {
  return `${formatOpsWeekday(date)} ${formatOpsDate(date)}`;
}

/** El rango de fechas de una semana: "16/11/2026 – 22/11/2026". */
export function formatDateRangeLabel(from: IsoDate, to: IsoDate): string {
  return `${formatOpsDate(from)} – ${formatOpsDate(to)}`;
}

/**
 * La franja como la lee la cabecera de columna: "07:00–07:30".
 *
 * Sin espacios alrededor del guion: son las columnas más angostas de la grilla y el ancho lo paga
 * cada una de las veintisiete.
 */
export function formatSlotLabel(slot: Slot): string {
  return `${slot.slot_start}–${slot.slot_end}`;
}

/** Un tramo de horario como lo lee una celda o el resumen del agente: "07:00–11:00". */
export function formatTimeRangeLabel(range: TimeRange): string {
  return `${range.start}–${range.end}`;
}

/** El conteo con su sustantivo: "1 agente", "5 agentes". */
export function agentsLabel(count: number): string {
  return count === 1 ? "1 agente" : `${count} agentes`;
}

/**
 * La palabra que concuerda con el conteo: con uno solo el sujeto es singular.
 *
 * Está acá y no en cada pantalla porque la concordancia es la misma en todas, y el informe de un
 * lote la necesita en cada línea: "1 agente pasa" y "3 agentes pasan" salen del mismo conteo.
 */
export function agree(count: number, singular: string, plural: string): string {
  return count === 1 ? singular : plural;
}
