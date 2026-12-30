// Filtros y búsqueda del maestro de agentes (T-014).
//
// Vive al lado del orden de `agentsTable.ts`. Se resuelve en cliente sobre todos los agentes de la
// campaña: `GET /agentes` no tiene búsqueda, y con la lista entera los conteos de cada vista salen de la
// misma lectura.

import type { Agent, AgentStatus } from "../types/agent";

/**
 * Qué agentes se están viendo.
 *
 * `"no-activities"` son los activos sin ninguna actividad habilitada: están en el maestro pero no se los
 * puede programar en nada.
 */
export type AgentStatusFilter = AgentStatus | "no-activities" | "all";

/** Activos: es la lista con la que se programa. El inactivo se conserva para los históricos. */
export const DEFAULT_AGENT_STATUS_FILTER: AgentStatusFilter = "active";

// En el orden en que se ofrecen: el por omisión primero y "todos" al final, que es el que amplía.
export const AGENT_STATUS_FILTERS: readonly AgentStatusFilter[] = [
  "active",
  "no-activities",
  "inactive",
  "all",
];

export const AGENT_STATUS_FILTER_LABELS: Record<AgentStatusFilter, string> = {
  active: "Activos",
  "no-activities": "Sin actividades",
  inactive: "Inactivos",
  all: "Todos",
};

export function isAgentStatusFilter(value: string | null): value is AgentStatusFilter {
  return value !== null && (AGENT_STATUS_FILTERS as readonly string[]).includes(value);
}

/** Si el agente entra en esa vista. */
export function matchesAgentStatus(agent: Agent, filter: AgentStatusFilter): boolean {
  switch (filter) {
    case "all":
      return true;
    case "no-activities":
      return agent.status === "active" && agent.allowed_activity_ids.length === 0;
    default:
      return agent.status === filter;
  }
}

/** Los criterios de la lista, que se combinan. */
export interface AgentClientFilters {
  status: AgentStatusFilter;
  /** Texto libre, ya recortado. Vacío es "sin búsqueda". */
  query: string;
  /** La actividad que el agente tiene que tener habilitada, o `null` para no filtrar. */
  activityId: string | null;
}

/**
 * Texto comparable: sin acentos y en minúsculas, para que "jose" encuentre a "José".
 *
 * `NFD` separa la letra de su tilde y el rango borra las tildes sueltas. Es la misma normalización
 * que hace la búsqueda de `AgentMultiSelect`; acá queda con nombre propio porque la usan la vista y
 * el selector, y el módulo no se cuelga del dominio de auditoría por tres líneas (T-001 §1.2).
 */
export function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

/**
 * Si el agente responde a la búsqueda, por nombre o por identificador de usuario del portal.
 *
 * El `id` interno queda fuera a propósito: es el identificador que genera el backend y nadie lo
 * tipea. El identificador que la tarea nombra es el del portal, que es el que Planeación conoce y
 * el que la lista muestra en su columna. Un agente sin acceso al portal (`user_id` nulo, C-06
 * abierta) simplemente no responde por ese campo.
 *
 * `needle` llega ya normalizado para no repetir la normalización en cada fila.
 */
export function matchesAgentSearch(agent: Agent, needle: string): boolean {
  if (normalizeSearchText(agent.full_name).includes(needle)) return true;
  return agent.user_id !== null && normalizeSearchText(agent.user_id).includes(needle);
}

/**
 * La lista filtrada por los criterios de cliente. Los filtros se combinan: un agente tiene que
 * cumplir con todos.
 *
 * Sin filtros devuelve la misma referencia que recibió, no una copia: así el `useMemo` de la vista
 * no invalida el orden ni el recorte cuando no hay nada que filtrar.
 */
export function filterAgents(
  agents: readonly Agent[],
  { status, query, activityId }: AgentClientFilters,
): readonly Agent[] {
  const needle = normalizeSearchText(query.trim());
  if (status === "all" && needle === "" && activityId === null) return agents;

  return agents.filter((agent) => {
    if (!matchesAgentStatus(agent, status)) return false;
    if (needle !== "" && !matchesAgentSearch(agent, needle)) return false;
    // La actividad habilitada es la que el agente puede realizar (brief §4): se busca en su lista,
    // no en lo que tenga programado esta semana, que es otra pregunta y otra pantalla.
    return activityId === null || agent.allowed_activity_ids.includes(activityId);
  });
}
