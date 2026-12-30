"use client";

import type { ReactNode } from "react";

import { formatDayKey } from "@/lib/utils/date";
import { cn } from "@/lib/utils/cn";
import { weekdayOf } from "@/lib/utils/week";

import type { ProgramFiltersState } from "../../hooks/useProgramFilters";
import type { IsoDate, Weekday } from "../../types/primitives";
import { FilterMultiSelect, type FilterOption } from "../shared/FilterMultiSelect";

/**
 * Los filtros de la grilla (T-052): días, agentes y actividades, combinables entre sí.
 *
 * La campaña y la semana también recortan lo que se ve, pero tienen su control más arriba: son qué
 * se está mirando. **No filtra nada**: los valores los guarda `useProgramFilters` y los aplica la
 * vista.
 */
interface ProgramFiltersProps {
  state: ProgramFiltersState;
  /** Las siete fechas de la semana. */
  dates: readonly IsoDate[];
  /** Las que se están mostrando, con el día por omisión ya resuelto. */
  shownDates: readonly IsoDate[];
  today: IsoDate;
  agents: readonly FilterOption[];
  activities: readonly FilterOption[];
  weekdayLabels: Record<Weekday, string>;
  /** Lo que va al final de la fila: el estado de la semana. */
  trailing?: ReactNode;
}

// Más etiquetas que estas ocupan varias filas y tapan la grilla: se resumen en una sola.
const MAX_CHIPS = 6;

const DAY_CLASS = "h-[34px] border border-l-0 px-2.5 text-[13px] first:border-l";

interface ChipProps {
  label: string;
  onRemove: () => void;
}

function Chip({ label, onRemove }: ChipProps) {
  return (
    <button
      type="button"
      onClick={onRemove}
      aria-label={`Quitar el filtro ${label}`}
      className="flex h-[24px] items-center gap-1.5 border border-[var(--accent)] bg-[var(--accent-100)] px-2 text-[12px] text-[var(--accent-700)] hover:border-[var(--accent-800)]"
    >
      {label} <span aria-hidden="true">✕</span>
    </button>
  );
}

interface ChipGroupProps {
  ids: readonly string[];
  options: readonly FilterOption[];
  /** "agentes", para el resumen de una selección larga. */
  plural: string;
  /** Lo que dice la etiqueta de un id que esta semana no trae. */
  missing: string;
  onRemove: (id: string) => void;
  onClear: () => void;
}

function ChipGroup({ ids, options, plural, missing, onRemove, onClear }: ChipGroupProps) {
  if (ids.length > MAX_CHIPS) {
    return <Chip label={`${ids.length} ${plural}`} onRemove={onClear} />;
  }
  return (
    <>
      {ids.map((id) => (
        <Chip
          key={id}
          label={options.find((option) => option.id === id)?.label ?? missing}
          onRemove={() => onRemove(id)}
        />
      ))}
    </>
  );
}

export function ProgramFilters({
  state,
  dates,
  shownDates,
  today,
  agents,
  activities,
  weekdayLabels,
  trailing,
}: ProgramFiltersProps) {
  const { filters, setDays, toggleDay, toggleAgent, toggleActivity, hasFilters, clear } = state;
  const hasChips = filters.agentIds.length > 0 || filters.activityIds.length > 0;

  function dayClass(isActive: boolean): string {
    return cn(
      DAY_CLASS,
      "border-[var(--divider)]",
      isActive
        ? "bg-[var(--accent-800)] font-semibold text-[var(--bg)]"
        : "text-[var(--text)] hover:bg-[var(--accent-100)]",
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Días" className="flex">
          {dates.map((date) => {
            const weekday = weekdayOf(date);
            return (
              <button
                key={date}
                type="button"
                // Con la semana entera el activo es "Toda la semana", no los siete.
                aria-pressed={filters.days !== "all" && shownDates.includes(date)}
                title={date === today ? `${formatDayKey(date)} · hoy` : formatDayKey(date)}
                onClick={() => toggleDay(weekday)}
                className={cn(
                  dayClass(filters.days !== "all" && shownDates.includes(date)),
                  date === today && "underline underline-offset-4",
                )}
              >
                {weekdayLabels[weekday]} {date.slice(8)}
              </button>
            );
          })}
          <button
            type="button"
            aria-pressed={filters.days === "all"}
            onClick={() => setDays(filters.days === "all" ? null : "all")}
            className={dayClass(filters.days === "all")}
          >
            Toda la semana
          </button>
        </div>

        <FilterMultiSelect
          label="Agentes"
          options={agents}
          value={filters.agentIds}
          onToggle={toggleAgent}
        />
        <FilterMultiSelect
          label="Actividades"
          options={activities}
          value={filters.activityIds}
          onToggle={toggleActivity}
        />

        {/* Deshabilitado y no escondido, como en Agentes: que aparezca movería los controles. */}
        <button
          type="button"
          onClick={clear}
          disabled={!hasFilters}
          className="h-[34px] px-2 text-[13px] text-[var(--accent-700)] underline disabled:opacity-45 disabled:no-underline"
        >
          Limpiar
        </button>

        {trailing !== undefined && <div className="ml-auto flex items-center gap-2">{trailing}</div>}
      </div>

      {hasChips && (
        <div className="flex flex-wrap gap-1.5">
          <ChipGroup
            ids={filters.agentIds}
            options={agents}
            plural="agentes"
            missing="Agente que no está esta semana"
            onRemove={toggleAgent}
            onClear={state.clearAgents}
          />
          <ChipGroup
            ids={filters.activityIds}
            options={activities}
            plural="actividades"
            missing="Actividad que no está en el catálogo"
            onRemove={toggleActivity}
            onClear={state.clearActivities}
          />
        </div>
      )}
    </div>
  );
}
