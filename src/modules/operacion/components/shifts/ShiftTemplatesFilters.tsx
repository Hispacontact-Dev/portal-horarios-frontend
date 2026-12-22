"use client";

import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";

import {
  SHIFT_TEMPLATE_STATUS_FILTERS,
  SHIFT_TEMPLATE_STATUS_FILTER_LABELS,
  type ShiftTemplateStatusFilter,
} from "../../utils/shiftTemplatesFilters";

/**
 * Los dos controles para encontrar una plantilla de la biblioteca (T-031).
 *
 * **No filtra nada**: recibe los valores vigentes y avisa cuando cambian. Quién los guarda es
 * `useShiftTemplatesFilters` —en la URL— y quién los aplica es `filterShiftTemplates`.
 *
 * **No hay control de campaña**, y no es un olvido: la plantilla de turno no tiene `campaign_id`, así
 * que no habría nada por lo que filtrar. El encabezado del panel lo dice en una línea.
 */
interface ShiftTemplatesFiltersProps {
  status: ShiftTemplateStatusFilter;
  onStatusChange: (status: ShiftTemplateStatusFilter) => void;
  /** Lo tipeado, que puede ir por delante del filtro aplicado mientras corre la pausa. */
  draftQuery: string;
  onDraftQueryChange: (value: string) => void;
  hasFilters: boolean;
  onClear: () => void;
}

const LABEL_CLASS = "flex items-center gap-2.5 text-[13px] text-[var(--text)]";

export function ShiftTemplatesFilters({
  status,
  onStatusChange,
  draftQuery,
  onDraftQueryChange,
  hasFilters,
  onClear,
}: ShiftTemplatesFiltersProps) {
  return (
    <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
      <label className={LABEL_CLASS}>
        Estado
        <Select
          value={status}
          onChange={(event) => onStatusChange(event.target.value as ShiftTemplateStatusFilter)}
          className="min-w-[130px]"
        >
          {SHIFT_TEMPLATE_STATUS_FILTERS.map((option) => (
            <option key={option} value={option}>
              {SHIFT_TEMPLATE_STATUS_FILTER_LABELS[option]}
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
          placeholder="Nombre del turno"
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
