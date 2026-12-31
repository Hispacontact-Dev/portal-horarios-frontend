"use client";

import { cn } from "@/lib/utils/cn";

import { opsCellVisual, type OpsCellVisual } from "../../theme/cell";
import type { AbsenceStatus } from "../../types/absenceStatus";
import type { Activity } from "../../types/activity";
import type { ProgramCellContent } from "../../types/program";
import { agentsLabel, agree } from "../../utils/format";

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
  /** Las que solo algunos de lo marcado tienen, con a cuántos les falta: se ponen a los demás. */
  missingCounts: ReadonlyMap<string, number>;
  /** Sin esto es solo la leyenda: `null` es borrar. */
  onAssign?: (content: ProgramCellContent | null, name: string) => void;
  onClearSelection: () => void;
  /** Abre la asignación por horario, que no necesita nada marcado. */
  onOpenRange: () => void;
}

const SWATCH_CLASS = "flex h-[24px] items-center px-2 text-[11px] font-medium";

interface SwatchProps {
  label: string;
  visual: OpsCellVisual;
  disabled?: boolean;
  /** A cuántos agentes de lo marcado no se les puede poner. */
  missingCount?: number;
  onClick?: () => void;
}

function Swatch({ label, visual, disabled = false, missingCount = 0, onClick }: SwatchProps) {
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
      title={
        disabled
          ? "Ninguno de los agentes marcados la tiene habilitada"
          : missingCount > 0
            ? `${agentsLabel(missingCount)} de lo marcado no la ${agree(missingCount, "tiene", "tienen")} habilitada`
            : undefined
      }
      className={cn(
        className,
        "hover:brightness-90 disabled:opacity-35 disabled:hover:brightness-100",
        missingCount > 0 && "opacity-65",
      )}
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
  missingCounts,
  onAssign,
  onClearSelection,
  onOpenRange,
}: ProgramPaletteProps) {
  return (
    <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Actividades y estados">
      {activities.map((activity) => (
        <Swatch
          key={activity.id}
          label={activity.name}
          visual={opsCellVisual({ kind: "activity", color: activity.color })}
          disabled={unavailableIds.has(activity.id)}
          missingCount={missingCounts.get(activity.id) ?? 0}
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
          <button
            type="button"
            onClick={onOpenRange}
            className="h-[24px] border border-[var(--accent)] px-2 text-[11px] font-semibold text-[var(--accent-700)] hover:bg-[var(--accent-100)]"
          >
            Por horario…
          </button>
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
