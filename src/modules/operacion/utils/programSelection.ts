// Lo marcado en la grilla de programación (T-056), en términos de agentes, días y horas.
//
// Lógica pura: la selección son posiciones en pantalla (`gridSelection.ts`) y acá se vuelve lo que se
// edita y lo que se lee.

import { paintRange, sameCellContent } from "../engine/paint";
import type { Slot, SlotMinutes, TimeRange } from "../types/primitives";
import type { DayProgram, ProgramCellContent, ProgramSegment } from "../types/program";
import { agentsLabel, formatTimeRangeLabel } from "./format";
import { selectedSpans, type GridSelection } from "./gridSelection";
import type { ProgramGridRow } from "./programGrid";

/** Una fila con algo marcado. */
export interface SelectedProgramRow {
  row: ProgramGridRow;
  /** Los tramos marcados, en orden y sin tocarse. */
  ranges: readonly TimeRange[];
  slotCount: number;
}

export function selectedProgramRows(
  rows: readonly ProgramGridRow[],
  slots: readonly Slot[],
  selection: GridSelection | null,
): SelectedProgramRow[] {
  if (selection === null) return [];
  return rows.flatMap((row, index) => {
    const spans = selectedSpans(selection, index).filter((span) => slots[span.last] !== undefined);
    if (spans.length === 0) return [];
    return [
      {
        row,
        ranges: spans.map((span) => ({
          start: slots[span.first]!.slot_start,
          end: slots[span.last]!.slot_end,
        })),
        slotCount: spans.reduce((total, span) => total + span.last - span.first + 1, 0),
      },
    ];
  });
}

/** Qué hay marcado: "3 agentes · 2 días · 08:00–10:00 · 24 franjas", o `null` si no hay nada. */
export function programSelectionLabel(selected: readonly SelectedProgramRow[]): string | null {
  const [first] = selected;
  if (first === undefined) return null;

  const agents = new Set(selected.map(({ row }) => row.day.agent_id));
  const dates = new Set(selected.map(({ row }) => row.day.date));
  const slotCount = selected.reduce((total, it) => total + it.slotCount, 0);

  // Las horas "HH:MM" se comparan como texto sin ambigüedad.
  const start = selected.map(({ ranges }) => ranges[0]!.start).sort()[0]!;
  const end = selected.map(({ ranges }) => ranges[ranges.length - 1]!.end).sort().at(-1)!;
  const isOneRange = selected.every(
    ({ ranges }) => ranges.length === 1 && ranges[0]!.start === start && ranges[0]!.end === end,
  );

  return [
    agents.size === 1 ? first.row.fullName : agentsLabel(agents.size),
    dates.size > 1 && `${dates.size} días`,
    isOneRange ? formatTimeRangeLabel({ start, end }) : `entre ${start} y ${end}`,
    slotCount === 1 ? "1 franja" : `${slotCount} franjas`,
  ]
    .filter((it) => it !== false)
    .join(" · ");
}

/** Lo que tienen todas las franjas marcadas, o `null` si están vacías o no tienen todas lo mismo. */
export function commonContent(
  selected: readonly SelectedProgramRow[],
): ProgramCellContent | null {
  let common: ProgramCellContent | null = null;
  for (const { row, ranges } of selected) {
    for (const range of ranges) {
      const content = row.day.segments.find(
        ({ start, end }) => start <= range.start && range.end <= end,
      )?.content;
      if (content === undefined) return null;
      if (common !== null && !sameCellContent(common, content)) return null;
      common = content;
    }
  }
  return common;
}

/** Los tramos del día con `content` en todo lo marcado, o `null` si no cambia nada. */
export function paintRanges(
  day: DayProgram,
  ranges: readonly TimeRange[],
  slotMinutes: SlotMinutes,
  content: ProgramCellContent | null,
): ProgramSegment[] | null {
  let painted: ProgramSegment[] | null = null;
  for (const range of ranges) {
    const current: DayProgram = painted === null ? day : { ...day, segments: painted };
    painted = paintRange(current, range, slotMinutes, content) ?? painted;
  }
  return painted;
}
