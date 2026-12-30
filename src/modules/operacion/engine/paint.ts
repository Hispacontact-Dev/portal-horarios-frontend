// Asignar un contenido a un rango de franjas de un día, que es la edición de la grilla.
//
// Lógica pura, con los intervalos semiabiertos `[inicio, fin)` del resto del motor. El resultado son
// los tramos del día completo, que es la unidad en la que se guarda.

import type { SlotMinutes, TimeRange } from "../types/primitives";
import type { DayProgram, ProgramCellContent, ProgramSegment } from "../types/program";
import { minutesOf, timeOf } from "./time";

export function sameCellContent(a: ProgramCellContent, b: ProgramCellContent): boolean {
  if (a.kind === "activity") return b.kind === "activity" && a.activity_id === b.activity_id;
  return b.kind === "absence" && a.status_id === b.status_id;
}

/**
 * Los tramos del día con `content` puesto en ese rango, o sin nada si es `null`.
 *
 * Asignar se recorta a la jornada, a franjas enteras: fuera del turno no hay nada que cubrir, y media
 * franja el backend la rechaza. Borrar no se recorta, porque lo que quedó fuera de la jornada es justo
 * lo que se quiere sacar. Devuelve `null` si no cambia nada.
 *
 * `range` tiene que estar alineado a las franjas: sale de las columnas de la grilla.
 */
export function paintRange(
  day: DayProgram,
  range: TimeRange,
  slotMinutes: SlotMinutes,
  content: ProgramCellContent | null,
): ProgramSegment[] | null {
  if (day.is_rest) return null;
  let start = minutesOf(range.start);
  let end = minutesOf(range.end);

  if (content !== null) {
    if (day.shift === null) return null;
    const slotsBefore = (minutes: number) => (minutes - minutesOf(range.start)) / slotMinutes;
    const firstSlot = Math.max(0, Math.ceil(slotsBefore(minutesOf(day.shift.start))));
    const lastSlot = Math.floor(slotsBefore(minutesOf(day.shift.end)));
    end = Math.min(end, start + lastSlot * slotMinutes);
    start += firstSlot * slotMinutes;
  }
  if (end <= start) return null;

  const pieces = day.segments.flatMap((segment) => {
    const from = minutesOf(segment.start);
    const to = minutesOf(segment.end);
    if (to <= start || from >= end) return [{ start: from, end: to, content: segment.content }];
    return [
      { start: from, end: start, content: segment.content },
      { start: end, end: to, content: segment.content },
    ].filter((piece) => piece.end > piece.start);
  });
  if (content !== null) pieces.push({ start, end, content });
  pieces.sort((a, b) => a.start - b.start);

  // Dos tramos seguidos de lo mismo son uno solo: sin esto, pintar franja por franja dejaría un tramo
  // por cada una.
  const merged: typeof pieces = [];
  for (const piece of pieces) {
    const last = merged[merged.length - 1];
    if (last !== undefined && last.end === piece.start && sameCellContent(last.content, piece.content)) {
      last.end = piece.end;
    } else {
      merged.push({ ...piece });
    }
  }

  const segments = merged.map((piece) => ({
    start: timeOf(piece.start),
    end: timeOf(piece.end),
    content: piece.content,
  }));
  return isSameProgram(segments, day.segments) ? null : segments;
}

function isSameProgram(a: readonly ProgramSegment[], b: readonly ProgramSegment[]): boolean {
  return (
    a.length === b.length &&
    a.every((segment, index) => {
      const other = b[index]!;
      return (
        segment.start === other.start &&
        segment.end === other.end &&
        sameCellContent(segment.content, other.content)
      );
    })
  );
}
