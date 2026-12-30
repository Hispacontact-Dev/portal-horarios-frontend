"use client";

import { Input } from "@/components/ui/Input";

import {
  AGENT_STATUS_FILTER_LABELS,
  AGENT_STATUS_FILTERS,
  type AgentStatusFilter,
} from "../../utils/agentsFilters";
import { ViewTabs } from "../shared/ViewTabs";

/**
 * Los controles para encontrar a un agente o a un grupo (T-014).
 *
 * **No filtra nada**: recibe los valores vigentes y avisa cuando cambian. Quién los guarda es
 * `useAgentsFilters` —en la URL— y quién los aplica es `filterAgents`. La actividad se filtra desde su
 * columna.
 */
interface AgentsFiltersProps {
  status: AgentStatusFilter;
  onStatusChange: (status: AgentStatusFilter) => void;
  counts: Record<AgentStatusFilter, number>;
  /** Lo tipeado, que puede ir por delante del filtro aplicado mientras corre la pausa. */
  draftQuery: string;
  onDraftQueryChange: (value: string) => void;
  /** El nombre de la actividad por la que se filtra, o `null`. */
  activityName: string | null;
  onClearActivity: () => void;
}

export function AgentsFilters({
  status,
  onStatusChange,
  counts,
  draftQuery,
  onDraftQueryChange,
  activityName,
  onClearActivity,
}: AgentsFiltersProps) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <ViewTabs
        label="Qué agentes ver"
        tabs={AGENT_STATUS_FILTERS.map((id) => ({
          id,
          label: AGENT_STATUS_FILTER_LABELS[id],
          count: counts[id],
        }))}
        value={status}
        onChange={onStatusChange}
      />
      <Input
        type="search"
        value={draftQuery}
        onChange={(event) => onDraftQueryChange(event.target.value)}
        placeholder="Buscar agente…"
        aria-label="Buscar por nombre o usuario"
        className="w-[200px]"
      />
      {activityName !== null && (
        <button
          type="button"
          onClick={onClearActivity}
          aria-label={`Quitar el filtro ${activityName}`}
          className="flex h-[24px] items-center gap-1.5 border border-[var(--accent)] bg-[var(--accent-100)] px-2 text-[12px] text-[var(--accent-700)] hover:border-[var(--accent-800)]"
        >
          Con {activityName} <span aria-hidden="true">✕</span>
        </button>
      )}
    </div>
  );
}
