"use client";

import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";

import type { AbsenceStatus } from "../../types/absenceStatus";
import type { IsoDate } from "../../types/primitives";
import { agentsLabel } from "../../utils/format";
import { restColumnLabel, type RestView } from "../../utils/restMatrix";
import { ViewTabs } from "../shared/ViewTabs";

/**
 * Qué agentes se ven y con qué estado se registran los descansos.
 */
interface RestToolbarProps {
  view: RestView;
  onViewChange: (view: RestView) => void;
  counts: Record<RestView, number>;
  query: string;
  onQueryChange: (query: string) => void;
  /** Los estados con los que se puede registrar. Vacío es que no se puede asignar. */
  statuses: readonly AbsenceStatus[];
  statusId: string;
  onStatusChange: (statusId: string) => void;
}

const VIEW_LABELS: Record<RestView, string> = {
  all: "Todos",
  "no-rest": "Sin descanso",
  conflicts: "Para corregir",
};

export function RestToolbar({
  view,
  onViewChange,
  counts,
  query,
  onQueryChange,
  statuses,
  statusId,
  onStatusChange,
}: RestToolbarProps) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <ViewTabs
        label="Qué agentes ver"
        tabs={(Object.keys(VIEW_LABELS) as RestView[]).map((id) => ({
          id,
          label: VIEW_LABELS[id],
          count: counts[id],
        }))}
        value={view}
        onChange={onViewChange}
      />

      <Input
        type="search"
        value={query}
        onChange={(event) => onQueryChange(event.target.value)}
        placeholder="Buscar agente…"
        aria-label="Buscar agente"
        className="h-[34px] w-[200px]"
      />

      {statuses.length > 0 && (
        <label className="ml-auto flex items-center gap-2 text-[13px] text-[var(--text)]">
          Registrar como
          <Select
            value={statusId}
            onChange={(event) => onStatusChange(event.target.value)}
            className="h-[34px] py-0"
          >
            {statuses.map((status) => (
              <option key={status.id} value={status.id}>
                {status.name}
              </option>
            ))}
          </Select>
        </label>
      )}
    </div>
  );
}

interface RestSelectionBarProps {
  count: number;
  dates: readonly IsoDate[];
  isSaving: boolean;
  onAssign: (date: IsoDate) => void;
  onClear: () => void;
}

/** Con agentes marcados, qué día descansan; sin ninguno, cómo se usa la tabla. */
export function RestSelectionBar({
  count,
  dates,
  isSaving,
  onAssign,
  onClear,
}: RestSelectionBarProps) {
  return (
    <div className="flex min-h-[28px] flex-wrap items-center gap-1.5 text-[12px] text-[var(--neutral-700)]">
      {count === 0 ? (
        <span>
          Tocá un día para que descanse. Para varios a la vez, marcalos y elegí el día.
        </span>
      ) : (
        <>
          <span role="status" className="mr-1 text-[13px] font-semibold text-[var(--text)]">
            {agentsLabel(count)}: {count === 1 ? "descansa" : "descansan"} el
          </span>
          {dates.map((date) => (
            <button
              key={date}
              type="button"
              disabled={isSaving}
              onClick={() => onAssign(date)}
              className="h-[28px] border border-[var(--accent)] px-2.5 text-[13px] text-[var(--accent-700)] hover:bg-[var(--accent-100)] disabled:opacity-45"
            >
              {restColumnLabel(date)}
            </button>
          ))}
          <button
            type="button"
            onClick={onClear}
            className="ml-1 text-[13px] text-[var(--accent-700)] underline"
          >
            Desmarcar
          </button>
        </>
      )}
    </div>
  );
}
