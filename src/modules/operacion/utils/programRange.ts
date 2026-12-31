// Asignar por horario (T-060): de "de 08:00 a 12:00", "hasta el fin del turno" o "todo el turno" a los
// tramos de cada día, que se asignan igual que lo marcado en la grilla. Lógica pura.

import type { IsoDate, Slot, TimeOfDay, TimeRange } from "../types/primitives";
import type { DayProgram, WeekProgram } from "../types/program";
import { programGridRows } from "./programGrid";
import type { SelectedProgramRow } from "./programSelection";

export type RangeMode = "range" | "until-end" | "shift";

export interface RangeChoice {
  mode: RangeMode;
  /** No se usa con "todo el turno". */
  start: TimeOfDay;
  /** Solo se usa con un horario fijo. */
  end: TimeOfDay;
}

/**
 * El tramo elegido, o `null` si no es un horario.
 *
 * Los dos que dependen del turno llegan hasta el cierre: al asignar, cada día se recorta a su jornada.
 */
export function chosenRange({ mode, start, end }: RangeChoice, slots: readonly Slot[]): TimeRange | null {
  const first = slots[0];
  const last = slots[slots.length - 1];
  if (first === undefined || last === undefined) return null;
  const range = {
    start: mode === "shift" ? first.slot_start : start,
    end: mode === "range" ? end : last.slot_end,
  };
  // Las horas "HH:MM" se comparan como texto sin ambigüedad.
  return range.start < range.end ? range : null;
}

/** El tramo sin las ausencias que el día ya tiene: el break y el almuerzo quedan donde están. */
export function withoutAbsences(day: DayProgram, range: TimeRange): TimeRange[] {
  let pieces = [range];
  for (const { start, end, content } of day.segments) {
    if (content.kind !== "absence") continue;
    pieces = pieces.flatMap((piece) =>
      end <= piece.start || start >= piece.end
        ? [piece]
        : [
            { start: piece.start, end: start },
            { start: end, end: piece.end },
          ].filter((it) => it.start < it.end),
    );
  }
  return pieces;
}

/** Los días de esos agentes con el tramo a asignar, en la misma forma que lo marcado en la grilla. */
export function rowsInRange(
  week: WeekProgram,
  agentIds: readonly string[],
  dates: readonly IsoDate[],
  range: TimeRange,
  keepsAbsences: boolean,
): SelectedProgramRow[] {
  const agents = new Set(agentIds);
  return programGridRows(week, dates)
    .filter((row) => agents.has(row.day.agent_id))
    .map((row) => ({
      row,
      ranges: keepsAbsences ? withoutAbsences(row.day, range) : [range],
      slotCount: 0,
    }));
}
