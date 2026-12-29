"use client";

import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";

import type { Activity } from "../../types/activity";
import {
  AGENT_STATUS_FILTER_LABELS,
  AGENT_STATUS_FILTERS,
  type AgentStatusFilter,
} from "../../utils/agentsFilters";

/**
 * Los controles para encontrar a un agente o a un grupo (T-014).
 *
 * **No filtra nada**: recibe los valores vigentes y avisa cuando cambian. Quién los guarda es
 * `useAgentsFilters` —en la URL— y quién los aplica son la consulta y `filterAgents`.
 *
 * Los tres van juntos en una fila y no en un panel plegable: son tres, y esconderlos obligaría a
 * abrirlos para saber si la lista está recortada. La campaña no está entre ellos: desde T-022 es el
 * alcance del módulo y se elige en el selector de la cabecera, no una vez por pantalla.
 */
interface AgentsFiltersProps {
  status: AgentStatusFilter;
  onStatusChange: (status: AgentStatusFilter) => void;
  /** El catálogo de la campaña, para nombrar las actividades que se pueden filtrar. */
  activities: readonly Activity[];
  /** Mientras el catálogo viaja no hay opciones que ofrecer. */
  activitiesLoading: boolean;
  activityId: string | null;
  onActivityChange: (activityId: string | null) => void;
  /** Lo tipeado, que puede ir por delante del filtro aplicado mientras corre la pausa. */
  draftQuery: string;
  onDraftQueryChange: (value: string) => void;
  /** Si hay alguno de los tres puesto: enciende el botón de limpiar. */
  hasFilters: boolean;
  onClear: () => void;
}

const LABEL_CLASS = "flex items-center gap-2.5 text-[13px] text-[var(--text)]";

export function AgentsFilters({
  status,
  onStatusChange,
  activities,
  activitiesLoading,
  activityId,
  onActivityChange,
  draftQuery,
  onDraftQueryChange,
  hasFilters,
  onClear,
}: AgentsFiltersProps) {
  return (
    <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
      <label className={LABEL_CLASS}>
        Estado
        <Select
          value={status}
          onChange={(event) => onStatusChange(event.target.value as AgentStatusFilter)}
          className="min-w-[130px]"
        >
          {AGENT_STATUS_FILTERS.map((option) => (
            <option key={option} value={option}>
              {AGENT_STATUS_FILTER_LABELS[option]}
            </option>
          ))}
        </Select>
      </label>

      <label className={LABEL_CLASS}>
        Actividad habilitada
        {/* El catálogo se ofrece completo, incluidas las deshabilitadas: un agente puede tener
            habilitada una actividad que la campaña después retiró, y esconderla del filtro lo
            dejaría imposible de encontrar por ahí. Filtrar es buscar en lo que ya hay. */}
        <Select
          value={activityId ?? ""}
          onChange={(event) => onActivityChange(event.target.value || null)}
          disabled={activitiesLoading || activities.length === 0}
          className="min-w-[190px]"
        >
          <option value="">Todas</option>
          {activities.map((activity) => (
            <option key={activity.id} value={activity.id}>
              {activity.name}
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
          placeholder="Nombre o identificador"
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
