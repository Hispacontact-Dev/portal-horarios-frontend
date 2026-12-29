// Programación diaria por agente y actividad (brief §8): el módulo principal del producto.
//
// Contrato: `backlog/ANEXO-A-T005-CONTRATO-API.md` §4 y §5, más `GET /mi-horario`, que el anexo
// había dejado afuera como hueco (§8, C-06) y el backend entregó con T-008. Vocabulario:
// `DayProgram` / `WeekProgram`, nunca `Schedule`, que está ocupado por el portal de Junta
// (T-001 §2.2).

import {
  dayProgramSaveInputSchema,
  dayProgramSchema,
  weekProgramSchema,
  type DayProgram,
  type DayProgramSaveInput,
  type ProgramFilters,
  type WeekProgram,
} from "../types/program";
import { opsFetch, parseOpsPayload } from "./client";
import { buildQuery } from "./query";

const SAVE_PATH = "/programacion/guardar";

// Lo que ve la grilla: agentes en filas, franjas en columnas. La respuesta trae el rango operativo,
// el tamaño de franja y el estado de la semana, así que la pantalla se arma con una sola petición.
export async function getWeekProgram(
  filters: ProgramFilters,
  signal?: AbortSignal,
): Promise<WeekProgram> {
  const query = buildQuery({
    campaign_id: filters.campaign_id,
    week_start: filters.week_start,
    date: filters.date,
    agent_id: filters.agent_id,
    activity_id: filters.activity_id,
  });
  return opsFetch(`/programacion${query}`, weekProgramSchema, { signal });
}

/**
 * El horario del agente autenticado: el portal de consulta del brief §11 (módulo 8), entregado por
 * el backend con T-008 (cierra **C-06**).
 *
 * Tres cosas que no se ven en la firma:
 *
 * 1. **`semana` va en español**, y es la única excepción al §1 del acuerdo —rutas en español, params
 *    en `snake_case` inglés—. El backend la declaró como tal: no es un descuido y no se "corrige" a
 *    `week_start`, que rompería la llamada.
 * 2. **No recibe `campaign_id` ni `agent_id`**: los dos salen del token vía `agent.user_id`. De ahí
 *    que la pantalla del agente tome su campaña de la respuesta — `GET /campanas` le responde 403.
 * 3. **Reusa `weekProgramSchema`**, porque la respuesta es la misma `WeekProgramOut` de
 *    `GET /programacion` con una sola fila en `agents`. No hay tipo nuevo que declarar.
 */
export async function getMySchedule(weekStart: string, signal?: AbortSignal): Promise<WeekProgram> {
  const query = buildQuery({ semana: weekStart });

  return opsFetch(`/mi-horario${query}`, weekProgramSchema, {
    signal,
    // El copy genérico del chasis no alcanza acá: los tres errores son situaciones distintas y la
    // persona no puede resolver ninguna por su cuenta, así que al menos tiene que entender cuál es.
    errorCopy: {
      403: "Esta semana todavía no está publicada. Vas a poder verla cuando Planeación la publique.",
      404: "Tu cuenta todavía no está vinculada a un agente. Pedile a Planeación que la vincule.",
      409: "Tu cuenta está vinculada a más de un agente. Pedile a Planeación que lo corrija.",
    },
  });
}

/**
 * Guarda el día completo de un agente, en lote. No es celda por celda: es la granularidad que el
 * backend ya sabe versionar (C-01, Anexo A §5).
 *
 * `expected_updated_at` se reenvía tal como lo entregó la lectura, incluido el `null` de un día sin
 * programación. Si no coincide, el backend responde 409 y se avisa que alguien más tocó ese día.
 *
 * El payload se valida antes de salir: es la segunda frontera que justificó `zod` en T-004. Una
 * celda mal formada que entra corrompe la cobertura de toda la campaña, y el error aparecería
 * recién al mirar el reporte.
 */
export async function saveDayProgram(input: DayProgramSaveInput): Promise<DayProgram> {
  const payload = parseOpsPayload(dayProgramSaveInputSchema, input, SAVE_PATH);

  return opsFetch(SAVE_PATH, dayProgramSchema, {
    method: "PUT",
    body: payload,
    errorCopy: {
      409: "Este día fue modificado por otra persona. Recargá los datos antes de guardar.",
    },
  });
}
