// Asignación masiva de descansos (T-044): a quiénes, qué día y con qué estado.
//
// Mismo reparto que el resto del módulo: acá las reglas que se prueban con valores —sin React y sin
// red—, y en `useRestBulkAssignment` las lecturas y el envío.
//
// **La vista previa sí puede nombrar a los afectados**, al revés que la de turnos (T-037): el
// descanso es de un solo día, así que con el maestro, los descansos y la programación de esa semana
// se sabe agente por agente qué va a pasar antes de escribir.
//
// **Las reglas son las de la celda.** Quién se puede asignar lo decide `restCellBlock`, igual que en
// la asignación individual de T-043: dos reglas distintas para la misma escritura terminarían
// aceptando en lote lo que la matriz no deja tocar de a uno.

import type { Agent } from "../types/agent";
import type { IsoDate } from "../types/primitives";
import type { WeekProgram } from "../types/program";
import type { RestAssignmentInput, RestsByDay } from "../types/rest";
import { buildRestMatrix, restCellBlock } from "./restMatrix";

/** Lo elegido en el panel. La cadena vacía es lo que todavía no se eligió. */
export interface RestBulkValues {
  agentIds: readonly string[];
  date: IsoDate;
  statusId: string;
}

export type RestBulkField = keyof RestBulkValues;

/** Un mensaje por campo con problema. Un campo sin entrada es un campo sin error. */
export type RestBulkErrors = Partial<Record<RestBulkField, string>>;

/** Un agente de la selección, con lo que hace falta para nombrarlo. */
export interface RestBulkAgent {
  agentId: string;
  fullName: string;
}

/** Un agente que queda afuera del lote y por qué. */
export interface RestBulkExclusion extends RestBulkAgent {
  reason: string;
}

/** La selección, repartida en lo que el lote va a hacer con cada agente. */
export interface RestBulkPlan {
  /** Los que reciben el descanso: es lo único que viaja en `agent_ids`. */
  assignable: RestBulkAgent[];
  /** Los que no hace falta o no se puede tocar: ya descansan ese día, o no están activos. */
  skipped: RestBulkExclusion[];
  /** Los que chocan con la programación: ese día no tienen un turno del cual descansar. */
  conflicts: RestBulkExclusion[];
}

/** Lo que falta antes de revisar: a quién, qué día y con qué estado. */
export function validateRestBulk(values: RestBulkValues): RestBulkErrors {
  const errors: RestBulkErrors = {};
  if (values.agentIds.length === 0) errors.agentIds = "Hay que elegir al menos un agente";
  if (values.date === "") errors.date = "Hay que elegir el día del descanso";
  if (values.statusId === "") errors.statusId = "Hay que elegir el estado del descanso";
  return errors;
}

/**
 * Reparte la selección entre asignables, omitidos y conflictos.
 *
 * **Los inactivos se sacan antes de mandar.** El backend rechaza el lote entero con un 422 si uno
 * solo no está activo, y el selector múltiple deja elegirlos: sin este paso, un inactivo marcado
 * por error dejaría sin descanso a todos los demás.
 *
 * `agents` es el maestro de la campaña **con los inactivos**: sin ellos no habría cómo nombrarlos.
 */
export function buildRestBulkPlan(
  values: RestBulkValues,
  weekStart: IsoDate,
  agents: readonly Agent[],
  rests: readonly RestsByDay[],
  program: WeekProgram,
): RestBulkPlan {
  const selected = new Set(values.agentIds);
  const chosen = agents.filter((agent) => selected.has(agent.id));
  const statusById = new Map(chosen.map((agent) => [agent.id, agent.status]));
  const plan: RestBulkPlan = { assignable: [], skipped: [], conflicts: [] };

  // La matriz ya cruza las tres lecturas y ordena por nombre: se recorre la columna del día elegido.
  for (const row of buildRestMatrix(weekStart, chosen, rests, program).rows) {
    const agent: RestBulkAgent = { agentId: row.agentId, fullName: row.fullName };
    if (statusById.get(row.agentId) !== "active") {
      plan.skipped.push({ ...agent, reason: "Está inactivo." });
      continue;
    }

    const cell = row.cells.find((it) => it.date === values.date);
    // Un día que no es de la semana leída no se puede juzgar, así que tampoco se manda.
    const block =
      cell === undefined ? "Ese día no es de la semana que se está mirando." : restCellBlock(cell);

    if (block === null) plan.assignable.push(agent);
    else if (cell?.resting === true) plan.skipped.push({ ...agent, reason: block });
    else plan.conflicts.push({ ...agent, reason: block });
  }

  // Un id que el maestro ya no trae: se dice igual, para que las tres listas sumen la selección.
  const known = new Set(chosen.map((agent) => agent.id));
  for (const agentId of selected) {
    if (known.has(agentId)) continue;
    plan.skipped.push({
      agentId,
      fullName: "Agente que ya no está en la campaña",
      reason: "No figura en el maestro.",
    });
  }

  return plan;
}

/** El cuerpo de la única llamada del lote: solo los asignables. */
export function buildRestBulkInput(values: RestBulkValues, plan: RestBulkPlan): RestAssignmentInput {
  return {
    agent_ids: plan.assignable.map((agent) => agent.agentId),
    date: values.date,
    status_id: values.statusId,
  };
}
