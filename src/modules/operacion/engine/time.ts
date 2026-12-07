// Las dos conversiones que el motor necesita para contar.
//
// En minutos enteros y no en horas decimales (el chasis tiene `toH` en `@/lib/utils/time`) porque
// acá se comparan y se suman bordes de tramo: una franja de 10 minutos en decimal es 0.1666… y las
// sumas dejan de ser exactas. El contrato declara la hora como `"HH:MM"`, así que la conversión es
// directa y no hay zonas horarias de por medio.
//
// Es la semilla de las utilidades de tiempo del módulo (T-010).

import type { TimeOfDay } from "../types/primitives";

export const MINUTES_PER_HOUR = 60;

/** `"07:30"` → `450`: minutos desde la medianoche. */
export function minutesOf(time: TimeOfDay): number {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * MINUTES_PER_HOUR + minutes;
}

/** `450` → `"07:00"`: la etiqueta de la hora en punto a la que pertenece ese minuto. */
export function hourLabelOf(minutes: number): TimeOfDay {
  const hour = Math.floor(minutes / MINUTES_PER_HOUR);
  return `${String(hour).padStart(2, "0")}:00`;
}

/**
 * `450` → `"07:30"`: la inversa de `minutesOf`.
 *
 * Es la conversión que el generador de fixtures tenía aparte como `toTime`, con la nota de que
 * decidir su forma desde una fixture era adelantarse a T-010. Acá queda decidida: minutos desde la
 * medianoche del mismo día, sin acarreo a la siguiente.
 *
 * **No valida el rango.** Fuera de [0, 1440) devuelve algo que no es una hora del día —`timeOf(1440)`
 * da `"24:00"` y `timeOf(-30)` da `"-1:30"`—, y el backend lo rechazaría con 422. No se recorta ni
 * se envuelve a propósito: un llamador que llegó ahí sumó mal un tramo, y un `"23:59"` silencioso
 * esconde el error en vez de mostrarlo. Dentro del módulo no es alcanzable con datos del contrato:
 * `operating_end` es 23:59 como máximo y `slotCount` solo cuenta franjas completas.
 */
export function timeOf(minutes: number): TimeOfDay {
  const hours = Math.floor(minutes / MINUTES_PER_HOUR);
  return `${String(hours).padStart(2, "0")}:${String(minutes % MINUTES_PER_HOUR).padStart(2, "0")}`;
}
