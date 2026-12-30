"use client";

import { useMemo, useState } from "react";

import type { Agent } from "../types/agent";
import {
  DEFAULT_AGENT_SORT,
  nextAgentSort,
  sortAgents,
  type AgentSort,
  type AgentSortColumn,
} from "../utils/agentsTable";

export interface AgentsTableState {
  rows: readonly Agent[];
  sort: AgentSort;
  /** Ordena por esa columna, o invierte el sentido si ya era la ordenada. */
  toggleSort: (column: AgentSortColumn) => void;
}

/** En qué orden se mira la lista de agentes. Es estado de la pantalla, no de la consulta. */
export function useAgentsTable(agents: readonly Agent[]): AgentsTableState {
  const [sort, setSort] = useState<AgentSort>(DEFAULT_AGENT_SORT);
  const rows = useMemo(() => sortAgents(agents, sort), [agents, sort]);

  return {
    rows,
    sort,
    toggleSort: (column) => setSort((current) => nextAgentSort(current, column)),
  };
}
