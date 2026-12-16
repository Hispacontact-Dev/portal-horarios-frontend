"use client";

import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";

import {
  ACTIVITY_STATUS_FILTER_LABELS,
  ACTIVITY_STATUS_FILTERS,
  type ActivityStatusFilter,
} from "../../utils/activitiesFilters";

/**
 * Los dos controles para encontrar una actividad del catálogo (T-023).
 *
 * **No filtra nada**: recibe los valores vigentes y avisa cuando cambian. Quién los guarda es
 * `useActivitiesFilters` —en la URL— y quién los aplica es `filterActivities`. La campaña no está
 * acá: se elige en el selector de la cabecera del módulo (T-022).
 */
interface ActivitiesFiltersProps {
  status: ActivityStatusFilter;
  onStatusChange: (status: ActivityStatusFilter) => void;
  /** Lo tipeado, que puede ir por delante del filtro aplicado mientras corre la pausa. */
  draftQuery: string;
  onDraftQueryChange: (value: string) => void;
  hasFilters: boolean;
  onClear: () => void;
}

const LABEL_CLASS = "flex items-center gap-2.5 text-[13px] text-[var(--text)]";

export function ActivitiesFilters({
  status,
  onStatusChange,
  draftQuery,
  onDraftQueryChange,
  hasFilters,
  onClear,
}: ActivitiesFiltersProps) {
  return (
    <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
      <label className={LABEL_CLASS}>
        Estado
        <Select
          value={status}
          onChange={(event) => onStatusChange(event.target.value as ActivityStatusFilter)}
          className="min-w-[130px]"
        >
          {ACTIVITY_STATUS_FILTERS.map((option) => (
            <option key={option} value={option}>
              {ACTIVITY_STATUS_FILTER_LABELS[option]}
            </option>
          ))}
        </Select>
      </label>

      <label className={LABEL_CLASS}>
        Buscar
        {/* `type="search"` por el botón de borrar que el navegador agrega: con la pausa del hook,
            vaciar el campo quita el filtro sin tener que apretar nada más. */}
        <Input
          type="search"
          value={draftQuery}
          onChange={(event) => onDraftQueryChange(event.target.value)}
          placeholder="Nombre de la actividad"
          className="min-w-[220px]"
        />
      </label>

      {/* Deshabilitado y no escondido: que el botón aparezca y desaparezca movería los controles de
          lugar justo cuando se los está usando. */}
      <Button variant="secondary" onClick={onClear} disabled={!hasFilters}>
        Limpiar filtros
      </Button>
    </div>
  );
}
