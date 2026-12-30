"use client";

import { cn } from "@/lib/utils/cn";

import type { ShiftTemplate } from "../../types/shift";
import { formatShiftWeekdayInitials } from "../../utils/shiftTemplatesFilters";

/**
 * Los turnos de la biblioteca, para ponerlos en lo marcado. Mismo gesto que en Programación: marcar
 * celdas y tocar qué asignarles.
 */
interface ShiftPaletteProps {
  templates: readonly ShiftTemplate[];
  /** Qué hay marcado, en palabras, o `null` si no hay nada. */
  selectionLabel: string | null;
  isSaving: boolean;
  onAssign: (template: ShiftTemplate) => void;
  /** Quitarle el turno a lo marcado. */
  onRemove: () => void;
  onClearSelection: () => void;
}

export function ShiftPalette({
  templates,
  selectionLabel,
  isSaving,
  onAssign,
  onRemove,
  onClearSelection,
}: ShiftPaletteProps) {
  return (
    <div
      role="group"
      aria-label="Turnos para asignar"
      // Con una biblioteca grande la fila se desplaza por dentro en vez de comerse la tabla.
      className="flex max-h-[68px] shrink-0 flex-wrap items-center gap-1.5 overflow-y-auto"
    >
      {templates.map((template) => (
        <button
          key={template.id}
          type="button"
          disabled={isSaving}
          onClick={() => onAssign(template)}
          title={`Se programa ${formatShiftWeekdayInitials(template.weekdays)}`}
          className={cn(
            "h-[28px] border border-[var(--accent)] px-2.5 text-[12px] text-[var(--accent-700)] hover:bg-[var(--accent-100)] disabled:opacity-45",
            selectionLabel !== null && "bg-[var(--accent-100)]",
          )}
        >
          <span className="font-semibold">{template.name}</span>{" "}
          <span className="tabular-nums">
            {template.start}–{template.end}
          </span>
        </button>
      ))}
      <span className="ml-1 flex items-center gap-2 text-[12px] text-[var(--neutral-700)]">
        <span role="status">
          {isSaving
            ? "Guardando…"
            : (selectionLabel ?? "Marcá días en la tabla y tocá el turno. Se guarda al tocarlo.")}
        </span>
        {selectionLabel !== null && !isSaving && (
          <>
            <button
              type="button"
              onClick={onRemove}
              className="text-[var(--accent-700)] underline"
            >
              Quitar turno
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
    </div>
  );
}
