// El orden de la lista de agentes (T-013).
//
// Vive acá y no en `engine/` por el mismo criterio que `utils/format.ts`: no deriva nada del
// dominio —no hay regla de negocio en "ordenar por nombre"—, reacomoda lo que la respuesta ya
// trajo.
//
// Se resuelve en cliente porque el contrato no lo ofrece: `GET /agentes` no tiene parámetro de orden.

import type { Agent } from "../types/agent";

/** Las columnas por las que se puede ordenar. */
export type AgentSortColumn = "full_name" | "weekly_contracted_hours" | "user_id";

export type SortDirection = "asc" | "desc";

export interface AgentSort {
  column: AgentSortColumn;
  direction: SortDirection;
}

// El maestro se lee por nombre: es el dato por el que se busca a alguien en una lista de personas.
export const DEFAULT_AGENT_SORT: AgentSort = { column: "full_name", direction: "asc" };

// `sensitivity: "base"` iguala acentos y mayúsculas (José y jose quedan juntos) y `numeric` ordena
// "Agente 2" antes de "Agente 10", que es lo que alguien espera al ver nombres numerados.
const collator = new Intl.Collator("es", { sensitivity: "base", numeric: true });

function compareAscending(column: AgentSortColumn, a: Agent, b: Agent): number {
  switch (column) {
    case "full_name":
      return collator.compare(a.full_name, b.full_name);
    case "weekly_contracted_hours":
      return a.weekly_contracted_hours - b.weekly_contracted_hours;
    case "user_id":
      // Los nulos ya quedaron resueltos en `sortAgents`: acá los dos lados tienen texto.
      return collator.compare(a.user_id ?? "", b.user_id ?? "");
  }
}

/** La lista ordenada, sin tocar la original. */
export function sortAgents(agents: readonly Agent[], sort: AgentSort): Agent[] {
  const factor = sort.direction === "asc" ? 1 : -1;

  return [...agents].sort((a, b) => {
    // Un agente sin usuario del portal va al final en los dos sentidos: `user_id` nulo es "este
    // dato falta" (C-06 sigue abierta y el alta no puede exigirlo), no un valor que se ordene. Por
    // eso se decide antes de aplicar el sentido, que es lo único que invierte el resto.
    if (sort.column === "user_id") {
      const missing = Number(a.user_id === null) - Number(b.user_id === null);
      if (missing !== 0) return missing;
    }

    const primary = compareAscending(sort.column, a, b) * factor;
    if (primary !== 0) return primary;

    // Desempate por nombre: dos agentes con las mismas horas contratadas salen alfabéticos y no en
    // el orden en que vino la respuesta, que cambia entre pedidos.
    return collator.compare(a.full_name, b.full_name);
  });
}

/**
 * El siguiente orden al pulsar la cabecera de una columna.
 *
 * La misma columna invierte el sentido; una columna nueva arranca ascendente. Que el primer clic
 * sea siempre ascendente es lo que hace que la cabecera se pueda pulsar sin mirar: el resultado no
 * depende de en qué sentido quedó la columna anterior.
 */
export function nextAgentSort(current: AgentSort, column: AgentSortColumn): AgentSort {
  if (current.column !== column) return { column, direction: "asc" };
  return { column, direction: current.direction === "asc" ? "desc" : "asc" };
}
