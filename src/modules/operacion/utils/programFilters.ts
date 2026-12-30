// Los filtros de la grilla de programación (T-052): días, agentes y actividades.
//
// Se resuelven en cliente: `GET /programacion` devuelve la semana entera de la campaña, así que
// filtrar no pide nada. Lógica pura; quien los guarda en la URL es `useProgramFilters`.

import { weekdayOf } from "@/lib/utils/week";

import { dayKey } from "../engine";
import type { IsoDate, Weekday } from "../types/primitives";
import type { ProgramGridRow } from "./programGrid";

/** Los días elegidos. `null` es el por omisión, el día en curso; `"all"`, la semana entera. */
export type ProgramDaysFilter = readonly Weekday[] | "all" | null;

export interface ProgramGridFilters {
  days: ProgramDaysFilter;
  agentIds: readonly string[];
  activityIds: readonly string[];
}

// El día va por nombre y no por fecha: así sigue valiendo al pasar de semana, y el enlace se lee.
const WEEKDAY_PARAM: Record<Weekday, string> = {
  monday: "lunes",
  tuesday: "martes",
  wednesday: "miercoles",
  thursday: "jueves",
  friday: "viernes",
  saturday: "sabado",
  sunday: "domingo",
};
const WEEKDAYS = Object.keys(WEEKDAY_PARAM) as Weekday[];
const ALL_DAYS_PARAM = "todos";

/** Los valores de `?dia` leídos de la URL. Lo que no es un día se ignora: la escribe cualquiera. */
export function daysFromParams(values: readonly string[]): ProgramDaysFilter {
  if (values.includes(ALL_DAYS_PARAM)) return "all";
  return normalizeDays(WEEKDAYS.filter((day) => values.includes(WEEKDAY_PARAM[day])));
}

export function daysToParams(days: ProgramDaysFilter): string[] {
  if (days === null) return [];
  return days === "all" ? [ALL_DAYS_PARAM] : days.map((day) => WEEKDAY_PARAM[day]);
}

/** Ningún día es el por omisión y los siete son la semana entera: una sola forma de decir cada cosa. */
function normalizeDays(days: readonly Weekday[]): ProgramDaysFilter {
  if (days.length === 0) return null;
  return days.length === WEEKDAYS.length ? "all" : days;
}

/**
 * Lo que queda al tocar un día.
 *
 * Desde el por omisión o desde la semana entera el toque **elige ese día solo**: ver el martes no
 * tiene que pedir además sacar el de hoy. A partir de ahí cada toque suma o saca.
 */
export function toggleDay(days: ProgramDaysFilter, day: Weekday): ProgramDaysFilter {
  if (days === null || days === "all") return [day];
  return normalizeDays(
    WEEKDAYS.filter((it) => (it === day ? !days.includes(it) : days.includes(it))),
  );
}

/** Las fechas de la semana que hay que mostrar. */
export function filterDates(
  dates: readonly IsoDate[],
  days: ProgramDaysFilter,
  today: IsoDate,
): readonly IsoDate[] {
  if (days === "all") return dates;
  if (days !== null) return dates.filter((date) => days.includes(weekdayOf(date)));
  // Una semana que no es la de hoy arranca por el lunes.
  return dates.includes(today) ? [today] : dates.slice(0, 1);
}

/**
 * Las filas que cumplen con los filtros: uno de los agentes **y** alguna de las actividades ese día.
 *
 * Los días de `unsaved` no se filtran por actividad. Vaciar un día le saca la actividad por la que se
 * lo estaba viendo, y la fila se iría de la pantalla con el cambio sin guardar.
 */
export function filterProgramRows(
  rows: readonly ProgramGridRow[],
  { agentIds, activityIds }: Pick<ProgramGridFilters, "agentIds" | "activityIds">,
  unsaved: ReadonlySet<string>,
): readonly ProgramGridRow[] {
  if (agentIds.length === 0 && activityIds.length === 0) return rows;
  const agents = new Set(agentIds);
  const activities = new Set(activityIds);

  return rows.filter(({ day }) => {
    if (agents.size > 0 && !agents.has(day.agent_id)) return false;
    if (activities.size === 0 || unsaved.has(dayKey(day.agent_id, day.date))) return true;
    // El descanso conserva los tramos del día, pero no se trabajan.
    return (
      !day.is_rest &&
      day.segments.some(
        ({ content }) => content.kind === "activity" && activities.has(content.activity_id),
      )
    );
  });
}
