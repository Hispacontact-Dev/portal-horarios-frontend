"use client";

import { cn } from "@/lib/utils/cn";

import { opsCellVisual, type OpsCellVisual } from "../../theme/cell";
import type { AbsenceStatus } from "../../types/absenceStatus";
import type { Activity } from "../../types/activity";
import type { ProgramCellContent } from "../../types/program";

/**
 * Qué significa cada color de la grilla y, para quien edita, con qué llenar lo marcado.
 *
 * Es la leyenda y la paleta a la vez: son la misma lista, y tenerla pegada a la grilla evita bajar a
 * buscar qué era cada color. Se usa en dos gestos: marcar franjas y tocar una actividad.
 *
 * Las listas se pintan en el orden en que llegan (el que Planeación configuró en el catálogo).
 */
interface ProgramPaletteProps {
  activities: readonly Activity[];
  statuses: readonly AbsenceStatus[];
  /** Qué hay marcado, en palabras, o `null` si no hay nada. */
  selectionLabel: string | null;
  /** Las actividades que nadie de lo marcado tiene habilitadas: se muestran, pero no se pueden poner. */
  unavailableIds: ReadonlySet<string>;
  /** Sin esto es solo la leyenda: `null` es borrar. */
  onAssign?: (content: ProgramCellContent | null, name: string) => void;
  onClearSelection: () => void;
}

const SWATCH_CLASS = "flex h-[24px] items-center px-2 text-[11px] font-medium";

interface SwatchProps {
  label: string;
  visual: OpsCellVisual;
  disabled?: boolean;
  onClick?: () => void;
}

function Swatch({ label, visual, disabled = false, onClick }: SwatchProps) {
  const className = cn(SWATCH_CLASS, visual.className);
  if (onClick === undefined) {
    return (
      <span className={className} style={visual.style}>
        {label}
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={disabled ? "Ninguno de los agentes marcados la tiene habilitada" : undefined}
      className={cn(className, "hover:brightness-90 disabled:opacity-35 disabled:hover:brightness-100")}
      style={visual.style}
    >
      {label}
    </button>
  );
}

export function ProgramPalette({
  activities,
  statuses,
  selectionLabel,
  unavailableIds,
  onAssign,
  onClearSelection,
}: ProgramPaletteProps) {
  return (
    <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Actividades y estados">
      {activities.map((activity) => (
        <Swatch
          key={activity.id}
          label={activity.name}
          visual={opsCellVisual({ kind: "activity", color: activity.color })}
          disabled={unavailableIds.has(activity.id)}
          {...(onAssign === undefined
            ? {}
            : {
                onClick: () =>
                  onAssign({ kind: "activity", activity_id: activity.id }, activity.name),
              })}
        />
      ))}
      {/* Todos en el mismo neutro: un estado no tiene color en el catálogo (C-05), lo distingue el
          nombre. */}
      {statuses.map((status) => (
        <Swatch
          key={status.id}
          label={status.name}
          visual={opsCellVisual({ kind: "absence" })}
          {...(onAssign === undefined
            ? {}
            : { onClick: () => onAssign({ kind: "absence", status_id: status.id }, status.name) })}
        />
      ))}
      <Swatch label="Sin programar" visual={opsCellVisual({ kind: "empty" })} />
      <Swatch label="Fuera de turno" visual={opsCellVisual({ kind: "blocked" })} />
      <Swatch label="! Conflicto" visual={opsCellVisual({ kind: "empty", conflict: true })} />

      {onAssign !== undefined && (
        <span className="ml-1 flex items-center gap-2 text-[12px] text-[var(--neutral-700)]">
          <span role="status">
            {selectionLabel ?? "Marcá franjas en la grilla y tocá qué asignarles."}
          </span>
          {selectionLabel !== null && (
            <>
              <button
                type="button"
                onClick={() => onAssign(null, "")}
                className="text-[var(--accent-700)] underline"
              >
                Vaciar
              </button>
              <button
                type="button"
                onClick={onClearSelection}
                className="text-[var(--accent-700)] underline"
              >
                Desmarcar
              </button>
            </>
          )}
        </span>
      )}
    </div>
  );
}
