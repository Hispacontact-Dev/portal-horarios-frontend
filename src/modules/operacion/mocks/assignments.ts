// El turno asignado, por agente-día.
//
// **No es un tipo del contrato.** Es cómo el backend guarda la jornada en `ops_shift_assignments`:
// con `start` y `end` propios y no como una referencia a la plantilla, para que modificar un turno
// no obligue a reconstruir la programación (brief §6).
//
// Vive acá, suelto de `../types/`, justamente porque T-004 no lo modeló: el frontend todavía no
// tiene este tipo, y `GET /programacion` todavía no lo devuelve. Ese hueco es el que el paso 7a
// destapa y el que está pedido al backend. Cuando el contrato lo exponga, este tipo se va y lo
// reemplaza el del módulo.

import type { IsoDate, TimeOfDay } from "../types/primitives";

export interface MockShiftAssignment {
  agent_id: string;
  date: IsoDate;
  start: TimeOfDay;
  end: TimeOfDay;
  /**
   * De qué plantilla salió la jornada, o `null` si es un turno personalizado (T-033).
   *
   * El backend lo guarda al lado de `start` y `end` (`ops_schedule_service.assign_shift`), que es
   * por qué está acá y no en `../types/`: es la forma de lo guardado, no la del contrato. La
   * **lectura** todavía no lo devuelve —`ShiftWindowOut` manda solo `start` y `end`—, así que de
   * este campo no sale ninguna marca en la grilla; ver `backlog/BACKEND-T033-MARCA-PERSONALIZADO.md`.
   */
  template_id: string | null;
}
