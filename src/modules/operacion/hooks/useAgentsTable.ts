"use client";

import { useMemo, useState } from "react";

import type { Agent } from "../types/agent";
import {
  AGENTS_PAGE_SIZE,
  DEFAULT_AGENT_SORT,
  nextAgentSort,
  pageCountOf,
  pageOf,
  pageRangeOf,
  sortAgents,
  type AgentSort,
  type AgentSortColumn,
  type PageRange,
} from "../utils/agentsTable";

/**
 * Cómo se está mirando la lista de agentes: orden y página.
 *
 * Es estado de la pantalla, no de la consulta. `useAgents` pide el maestro con los dos filtros que
 * el contrato acepta; cómo se recorre lo que contestó es de acá, igual que la búsqueda es de
 * `AgentMultiSelect`. Así la tabla no decide nada —recibe las filas que le toca pintar— y el orden
 * se puede verificar sin montarla.
 *
 * ```tsx
 * const { state } = useAgents({ campaignId, includeInactive });
 * const table = useAgentsTable({ agents, resetKey: `${campaignId}:${includeInactive}` });
 * ```
 */
export interface UseAgentsTableOptions {
  /** La lista completa que contestó el backend, sin ordenar ni recortar. */
  agents: readonly Agent[];
  /**
   * Los filtros con los que se pidió esa lista, serializados.
   *
   * Cuando cambia, la página vuelve a la primera: la página 3 de una campaña no significa nada en
   * otra. No se mira `agents` para esto porque cada refresco trae un arreglo nuevo y sacaría a
   * alguien de la página donde estaba leyendo.
   */
  resetKey: string;
  /** Filas por página. Por omisión, `AGENTS_PAGE_SIZE`. */
  pageSize?: number;
}

export interface AgentsTableState {
  /** Las filas de la página actual, ya ordenadas. */
  rows: readonly Agent[];
  sort: AgentSort;
  /** Ordena por esa columna, o invierte el sentido si ya era la ordenada. Vuelve a la página 1. */
  toggleSort: (column: AgentSortColumn) => void;
  /** Página actual, empezando en 1. */
  page: number;
  pageCount: number;
  /** Cuántos agentes tiene la lista completa, no la página. */
  total: number;
  /** El rango de filas que ocupa la página dentro del total. */
  range: PageRange;
  goToPage: (page: number) => void;
}

export function useAgentsTable({
  agents,
  resetKey,
  pageSize = AGENTS_PAGE_SIZE,
}: UseAgentsTableOptions): AgentsTableState {
  const [sort, setSort] = useState<AgentSort>(DEFAULT_AGENT_SORT);
  const [requestedPage, setRequestedPage] = useState(1);
  const [lastResetKey, setLastResetKey] = useState(resetKey);

  // Ajuste de estado durante el render, el patrón que React documenta para "una prop cambió y este
  // estado ya no aplica". Un `useEffect` pintaría una vez la página vieja con la lista nueva antes
  // de corregirse; esto no llega a pintarla.
  if (resetKey !== lastResetKey) {
    setLastResetKey(resetKey);
    setRequestedPage(1);
  }

  const total = agents.length;
  const pageCount = pageCountOf(total, pageSize);

  // La página pedida se recorta contra el total en vez de guardarse ya corregida: si la lista se
  // acorta —alguien apaga "incluir inactivos" con la página 4 abierta— se muestra la última que
  // existe, y no una página vacía ni un salto a la primera.
  const page = Math.min(requestedPage, pageCount);

  const sorted = useMemo(() => sortAgents(agents, sort), [agents, sort]);
  const rows = useMemo(() => pageOf(sorted, page, pageSize), [sorted, page, pageSize]);

  return {
    rows,
    sort,
    toggleSort: (column) => {
      setSort((current) => nextAgentSort(current, column));
      // Ordenar cambia quién está en la página 1: quedarse en la 3 mostraría un tramo del medio de
      // una lista que la persona acaba de reordenar para ver sus extremos.
      setRequestedPage(1);
    },
    page,
    pageCount,
    total,
    range: pageRangeOf(total, page, pageSize),
    goToPage: (next) => setRequestedPage(Math.min(Math.max(next, 1), pageCount)),
  };
}
