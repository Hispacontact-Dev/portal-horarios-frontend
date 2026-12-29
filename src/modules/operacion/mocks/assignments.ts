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
}
