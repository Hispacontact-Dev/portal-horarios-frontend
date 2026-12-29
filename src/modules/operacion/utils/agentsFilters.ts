// Filtros y búsqueda del maestro de agentes (T-014).
//
// Vive al lado del orden y la paginación de `agentsTable.ts`, y por la misma razón: `GET /agentes`
// acepta `campaign_id` y `status` y nada más (Anexo A §4). La campaña y el estado viajan en la
// consulta —`agentStatusQuery` los traduce—; el texto y la actividad habilitada se resuelven sobre
// la lista que el backend ya contestó, igual que la búsqueda de `AgentMultiSelect`.

import type { Agent, AgentStatus } from "../types/agent";

/**
 * El estado por el que se filtra la lista.
 *
 * Es un valor más que el `AgentStatus` del contrato: `"all"` significa "sin filtro", que la
 * consulta expresa omitiendo el parámetro. Reemplaza al interruptor "incluir inactivos" de T-013,
 * que no podía pedir **solo** a los inactivos —el caso de quien revisa a quién reactivar.
 */
export type AgentStatusFilter = AgentStatus | "all";

/** Activos: es la lista con la que se programa. El inactivo se conserva para los históricos. */
export const DEFAULT_AGENT_STATUS_FILTER: AgentStatusFilter = "active";

// En el orden en que se ofrecen: el por omisión primero y "todos" al final, que es el que amplía.
export const AGENT_STATUS_FILTERS: readonly AgentStatusFilter[] = ["active", "inactive", "all"];

export const AGENT_STATUS_FILTER_LABELS: Record<AgentStatusFilter, string> = {
  active: "Activos",
  inactive: "Inactivos",
  all: "Todos",
};

export function isAgentStatusFilter(value: string | null): value is AgentStatusFilter {
  return value !== null && (AGENT_STATUS_FILTERS as readonly string[]).includes(value);
}

/** El `status` que viaja en la consulta, o `null` para no filtrar por estado. */
export function agentStatusQuery(filter: AgentStatusFilter): AgentStatus | null {
  return filter === "all" ? null : filter;
}

/**
 * Los dos filtros que se aplican en cliente.
 *
 * El estado no está acá: ese recorta la consulta, no la respuesta.
 */
export interface AgentClientFilters {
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
  { query, activityId }: AgentClientFilters,
): readonly Agent[] {
  const needle = normalizeSearchText(query.trim());
  if (needle === "" && activityId === null) return agents;

  return agents.filter((agent) => {
    if (needle !== "" && !matchesAgentSearch(agent, needle)) return false;
    // La actividad habilitada es la que el agente puede realizar (brief §4): se busca en su lista,
    // no en lo que tenga programado esta semana, que es otra pregunta y otra pantalla.
    return activityId === null || agent.allowed_activity_ids.includes(activityId);
  });
}
