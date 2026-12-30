"use client";

import { useMemo } from "react";
import { useSearchParams } from "next/navigation";

import type { IsoDate, Weekday } from "../types/primitives";
import {
  daysFromParams,
  daysToParams,
  toggleDay,
  type ProgramDaysFilter,
  type ProgramGridFilters,
} from "../utils/programFilters";

/**
 * La semana y los filtros de la grilla, guardados en la URL (T-052).
 *
 * Mismo criterio que `useAgentsFilters`: la URL es la única persistencia, así que recargar conserva
 * la vista y el enlace se comparte. La campaña no está acá: la escribe `OpsCampaignProvider` en esta
 * misma URL, y al cambiarla suelta los agentes y las actividades, que son de la anterior.
 *
 * Los filtros de varios valores van con el parámetro repetido (`?agente=a&agente=b`).
 */
export interface ProgramFiltersState {
  filters: ProgramGridFilters;
  /** El lunes pedido, sin validar, o `null` si la URL no nombra ninguno. */
  weekParam: string | null;
  /** `null` es la semana en curso, que no se escribe en la URL. */
  setWeek: (weekStart: IsoDate | null) => void;
  setDays: (days: ProgramDaysFilter) => void;
  /** Suma o saca un día, un agente o una actividad de lo que haya elegido. */
  toggleDay: (day: Weekday) => void;
  toggleAgent: (agentId: string) => void;
  toggleActivity: (activityId: string) => void;
  clearAgents: () => void;
  clearActivities: () => void;
  /** Si hay algo puesto además de la campaña y la semana, que son qué se mira y no un recorte. */
  hasFilters: boolean;
  clear: () => void;
}

/**
 * Los params de este momento, y no los del último render: dos casillas marcadas seguidas parten cada
 * una de lo que dejó la anterior.
 */
function currentParams(): URLSearchParams {
  return new URLSearchParams(window.location.search);
}

function write(patch: Record<string, readonly string[]>) {
  const next = currentParams();
  for (const [key, values] of Object.entries(patch)) {
    next.delete(key);
    for (const value of values) next.append(key, value);
  }
  const query = next.toString();
  // `replaceState` y no `router.replace`: filtrar no pide nada al servidor, y esperar esa vuelta
  // demoraría cada casilla. Next lo sincroniza con `useSearchParams`.
  window.history.replaceState(null, "", query === "" ? window.location.pathname : `?${query}`);
}

function toggleValue(key: string, value: string) {
  const values = currentParams().getAll(key);
  write({
    [key]: values.includes(value) ? values.filter((it) => it !== value) : [...values, value],
  });
}

export function useProgramFilters(): ProgramFiltersState {
  const params = useSearchParams().toString();

  const { filters, weekParam } = useMemo(() => {
    const current = new URLSearchParams(params);
    return {
      weekParam: current.get("semana"),
      filters: {
        days: daysFromParams(current.getAll("dia")),
        agentIds: [...new Set(current.getAll("agente"))],
        activityIds: [...new Set(current.getAll("actividad"))],
      },
    };
  }, [params]);

  return {
    filters,
    weekParam,
    setWeek: (weekStart) => write({ semana: weekStart === null ? [] : [weekStart] }),
    setDays: (days) => write({ dia: daysToParams(days) }),
    toggleDay: (day) =>
      write({ dia: daysToParams(toggleDay(daysFromParams(currentParams().getAll("dia")), day)) }),
    toggleAgent: (agentId) => toggleValue("agente", agentId),
    toggleActivity: (activityId) => toggleValue("actividad", activityId),
    clearAgents: () => write({ agente: [] }),
    clearActivities: () => write({ actividad: [] }),
    hasFilters:
      filters.days !== null || filters.agentIds.length > 0 || filters.activityIds.length > 0,
    clear: () => write({ dia: [], agente: [], actividad: [] }),
  };
}
