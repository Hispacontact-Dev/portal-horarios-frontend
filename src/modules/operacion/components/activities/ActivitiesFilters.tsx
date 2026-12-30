"use client";

import { Input } from "@/components/ui/Input";

import {
  ACTIVITY_STATUS_FILTERS,
  ACTIVITY_STATUS_FILTER_LABELS,
  type ActivityStatusFilter,
} from "../../utils/activitiesFilters";
import { ViewTabs } from "../shared/ViewTabs";

/**
 * Los dos controles para encontrar una actividad del catálogo (T-023).
 *
 * **No filtra nada**: recibe los valores vigentes y avisa cuando cambian. Quién los guarda es
 * `useActivitiesFilters` —en la URL— y quién los aplica es `filterActivities`.
 */
interface ActivitiesFiltersProps {
  status: ActivityStatusFilter;
  onStatusChange: (status: ActivityStatusFilter) => void;
  counts: Record<ActivityStatusFilter, number>;
  /** Lo tipeado, que puede ir por delante del filtro aplicado mientras corre la pausa. */
  draftQuery: string;
  onDraftQueryChange: (value: string) => void;
}

export function ActivitiesFilters({
  status,
  onStatusChange,
  counts,
  draftQuery,
  onDraftQueryChange,
}: ActivitiesFiltersProps) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <ViewTabs
        label="Qué actividades ver"
        tabs={ACTIVITY_STATUS_FILTERS.map((id) => ({
          id,
          label: ACTIVITY_STATUS_FILTER_LABELS[id],
          count: counts[id],
        }))}
        value={status}
        onChange={onStatusChange}
      />
      <Input
        type="search"
        value={draftQuery}
        onChange={(event) => onDraftQueryChange(event.target.value)}
        placeholder="Buscar actividad…"
        aria-label="Buscar actividad"
        className="w-[200px]"
      />
    </div>
  );
}
