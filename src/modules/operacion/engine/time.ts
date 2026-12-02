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
