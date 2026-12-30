"use client";

import { Input } from "@/components/ui/Input";

import {
  SHIFT_TEMPLATE_STATUS_FILTERS,
  SHIFT_TEMPLATE_STATUS_FILTER_LABELS,
  type ShiftTemplateStatusFilter,
} from "../../utils/shiftTemplatesFilters";
import { ViewTabs } from "../shared/ViewTabs";

/**
 * Los dos controles para encontrar una plantilla de la biblioteca (T-031).
 *
 * **No filtra nada**: recibe los valores vigentes y avisa cuando cambian. Quién los guarda es
 * `useShiftTemplatesFilters` —en la URL— y quién los aplica es `filterShiftTemplates`.
 */
interface ShiftTemplatesFiltersProps {
  status: ShiftTemplateStatusFilter;
  onStatusChange: (status: ShiftTemplateStatusFilter) => void;
  counts: Record<ShiftTemplateStatusFilter, number>;
  /** Lo tipeado, que puede ir por delante del filtro aplicado mientras corre la pausa. */
  draftQuery: string;
  onDraftQueryChange: (value: string) => void;
}

export function ShiftTemplatesFilters({
  status,
  onStatusChange,
  counts,
  draftQuery,
  onDraftQueryChange,
}: ShiftTemplatesFiltersProps) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <ViewTabs
        label="Qué turnos ver"
        tabs={SHIFT_TEMPLATE_STATUS_FILTERS.map((id) => ({
          id,
          label: SHIFT_TEMPLATE_STATUS_FILTER_LABELS[id],
          count: counts[id],
        }))}
        value={status}
        onChange={onStatusChange}
      />
      <Input
        type="search"
        value={draftQuery}
        onChange={(event) => onDraftQueryChange(event.target.value)}
        placeholder="Buscar turno…"
        aria-label="Buscar turno"
        className="w-[200px]"
      />
    </div>
  );
}
