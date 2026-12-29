// Las franjas de la grilla: generarlas, ubicarlas y compararlas (T-010).
//
// Una franja es la columna de la programación, y su tamaño es dato de la campaña (`slot_minutes`),
// nunca una constante: el brief fija 30 minutos para la operación de hoy y lo declara configurable,
// y C-10 —qué granularidades se admiten— sigue abierta. Por eso todas las funciones de acá reciben
// el rango y el tamaño, y ninguna asume 07:00–20:30 ni 30 minutos.
//
// **Todo intervalo es semiabierto `[inicio, fin)`.** Es la regla que ya aplicaba la cobertura, y la
// que hace que dos franjas contiguas no se pisen: 07:00–07:30 y 07:30–08:00 son vecinas, no
// solapadas. `operating_end` es entonces la hora de cierre y no pertenece a ninguna franja.

import type { Slot, SlotMinutes, TimeOfDay, TimeRange } from "../types/primitives";
import { minutesOf, timeOf } from "./time";

/** Lo que devuelve `slotIndexOf` para una hora que no cae en ninguna franja del rango. */
export const NO_SLOT = -1;

/** Minutos que dura un tramo. Negativo si viene al revés, que es como el llamador lo detecta. */
export function durationMinutes(range: TimeRange): number {
  return minutesOf(range.end) - minutesOf(range.start);
}

/**
 * La regla de solape, en minutos desde la medianoche.
 *
 * Es la definición única de "se cruzan" del módulo, y existe en minutos además de en `TimeRange`
 * porque la cobertura compara contra una hora que calcula como número: pasarla por `"HH:MM"` la
 * obligaría a fabricar un `"24:00"` para el borde de las 23:00, que no es una hora del día.
 */
export function overlapsMinutes(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number,
): boolean {
  return aStart < bEnd && aEnd > bStart;
}

/**
 * Si dos tramos se cruzan, con los extremos semiabiertos.
 *
 * 07:00–08:00 y 08:00–09:00 **no** se solapan; 07:30–08:30 se solapa con los dos. Es la misma
 * cuenta que la cobertura hacía inline para decidir si un tramo cubre parte de una hora.
 */
export function overlaps(a: TimeRange, b: TimeRange): boolean {
  return overlapsMinutes(
    minutesOf(a.start),
    minutesOf(a.end),
    minutesOf(b.start),
    minutesOf(b.end),
  );
}

/**
 * Cuántas franjas completas entran en el rango.
 *
 * Solo las completas: un rango 07:00–20:30 con franjas de 60 minutos da 13 y los 30 minutos
 * finales quedan afuera. Media franja no es una columna de la grilla, y el backend rechaza con 422
 * un tramo desalineado, así que ofrecerla sería ofrecer un guardado que va a fallar.
 */
export function slotCount(range: TimeRange, slotMinutes: SlotMinutes): number {
  return Math.max(0, Math.floor(durationMinutes(range) / slotMinutes));
}

/** Las franjas del rango, en orden. Las columnas de la grilla. */
export function buildSlots(range: TimeRange, slotMinutes: SlotMinutes): Slot[] {
  const start = minutesOf(range.start);
  const slots: Slot[] = [];

  for (let index = 0; index < slotCount(range, slotMinutes); index += 1) {
    const slotStart = start + index * slotMinutes;
    slots.push({ slot_start: timeOf(slotStart), slot_end: timeOf(slotStart + slotMinutes) });
  }

  return slots;
}

/**
 * El índice posicional de la franja que contiene esa hora: 0 es la primera del rango.
 *
 * `NO_SLOT` si la hora cae antes del inicio, en el cierre o después, o en los minutos sobrantes que
 * no completan una franja. La hora de cierre nunca tiene franja: con el intervalo semiabierto,
 * 20:30 es el borde de salida de la última, no el comienzo de una nueva.
 */
export function slotIndexOf(
  time: TimeOfDay,
  range: TimeRange,
  slotMinutes: SlotMinutes,
): number {
  const offset = minutesOf(time) - minutesOf(range.start);
  if (offset < 0) return NO_SLOT;

  const index = Math.floor(offset / slotMinutes);
  return index < slotCount(range, slotMinutes) ? index : NO_SLOT;
}

/**
 * La franja que está en esa posición, o `null` fuera del rango.
 *
 * Se calcula en vez de indexar `buildSlots`, que armaría las 27 franjas para devolver una.
 */
export function slotAt(
  index: number,
  range: TimeRange,
  slotMinutes: SlotMinutes,
): Slot | null {
  if (index < 0 || index >= slotCount(range, slotMinutes)) return null;

  const slotStart = minutesOf(range.start) + index * slotMinutes;
  return { slot_start: timeOf(slotStart), slot_end: timeOf(slotStart + slotMinutes) };
}

/**
 * Si esa hora cae justo en un borde de franja del rango.
 *
 * Es la validación que el backend hace al guardar un tramo (422 si está desalineado), y la que el
 * mock replicaba inline.
 *
 * La hora de cierre pasa el chequeo **solo si cae en un múltiplo de la franja**, aunque no sea el
 * `start` de ninguna: con cierre 20:30 y franjas de 30 minutos es el `end` de la última y vale,
 * pero con franjas de 60 no, y ahí el backend también responde 422. Es decir: ser borde de salida
 * de la jornada no alcanza, hay que estar sobre la rejilla.
 */
export function isAlignedToSlot(
  time: TimeOfDay,
  range: TimeRange,
  slotMinutes: SlotMinutes,
): boolean {
  const offset = minutesOf(time) - minutesOf(range.start);
  return offset >= 0 && offset % slotMinutes === 0;
}
