// Asignar algo a lo marcado y saber qué no se pudo (T-059). Lógica pura.
//
// Lo que no se puede se omite y se dice: a un agente no se le pone una actividad que no tiene
// habilitada (brief §4), y fuera de su turno no hay nada que cubrir. El backend valida lo mismo al
// guardar; acá se evita llegar hasta ahí.

import { formatDayKey } from "@/lib/utils/date";

import { overlaps } from "../engine/slots";
import type { SlotMinutes, TimeRange } from "../types/primitives";
import type { DayProgram, ProgramCellContent, ProgramSegment } from "../types/program";
import { invalidContent, type ContentRules } from "./cellConflict";
import { agentsLabel, agree } from "./format";
import { paintRanges, type SelectedProgramRow } from "./programSelection";

export interface AssignResult {
  edits: { day: DayProgram; segments: ProgramSegment[] }[];
  /** Los agentes a los que no se les puso porque no la tienen habilitada. */
  notAllowed: readonly string[];
  /** Los que no trabajan en ese horario. */
  offShift: readonly string[];
}

/** Si el agente trabaja en algo de esos tramos: si no, no hay dónde asignarle nada. */
function isWorkingIn(day: DayProgram, ranges: readonly TimeRange[]): boolean {
  const { shift } = day;
  return !day.is_rest && shift !== null && ranges.some((range) => overlaps(shift, range));
}

/** Pone `content` en lo marcado, o lo vacía con `null`, y dice a quién no se le pudo. */
export function assignContent(
  selected: readonly SelectedProgramRow[],
  content: ProgramCellContent | null,
  slotMinutes: SlotMinutes,
  rules: ContentRules,
): AssignResult {
  const edits: AssignResult["edits"] = [];
  const notAllowed = new Set<string>();
  const offShift = new Set<string>();

  for (const { row, ranges } of selected) {
    const { day, fullName } = row;
    if (content !== null && invalidContent(day.agent_id, content, rules) !== null) {
      notAllowed.add(fullName);
      continue;
    }
    const segments = paintRanges(day, ranges, slotMinutes, content);
    if (segments !== null) edits.push({ day, segments });
    else if (content !== null && !isWorkingIn(day, ranges)) offShift.add(fullName);
  }
  return { edits, notAllowed: [...notAllowed], offShift: [...offShift] };
}

/** Los primeros nombres y cuántos más: "Laura Gómez, Juan Herrera y 3 más". */
export function namesLabel(names: readonly string[]): string {
  if (names.length <= 2) return names.join(" y ");
  return `${names.slice(0, 2).join(", ")} y ${names.length - 2} más`;
}

/** Lo que no se asignó y por qué, o `null` si se pudo todo. */
export function skippedLabel(
  { notAllowed, offShift }: AssignResult,
  name: string,
  /** Antes de aplicar se dice en presente. */
  verb: "asignó" | "asigna" = "asignó",
): string | null {
  const reasons = [
    notAllowed.length > 0 &&
      `${namesLabel(notAllowed)} no ${agree(notAllowed.length, "tiene", "tienen")} ${name} habilitada`,
    offShift.length > 0 &&
      `${namesLabel(offShift)} no ${agree(offShift.length, "trabaja", "trabajan")} en ese horario`,
  ].filter((it) => it !== false);
  if (reasons.length === 0) return null;

  const total = new Set([...notAllowed, ...offShift]).size;
  const text = reasons.join(". ");
  return total === 1 ? `No se ${verb}: ${text}` : `No se ${verb} a ${agentsLabel(total)}: ${text}`;
}

/** Si el backend va a rechazar ese día: tiene algo que el agente no puede hacer o que se retiró. */
export function isRejectedDay(day: DayProgram, rules: ContentRules): boolean {
  return day.segments.some(({ content }) => invalidContent(day.agent_id, content, rules) !== null);
}

/** Qué días con cambios no se van a guardar y qué hacer. */
export function rejectedDaysLabel(
  days: readonly DayProgram[],
  nameOf: (agentId: string) => string,
): string {
  const who = namesLabel(days.map((day) => `${nameOf(day.agent_id)} (${formatDayKey(day.date)})`));
  return (
    `${agree(days.length, "1 día no se puede guardar", `${days.length} días no se pueden guardar`)}: ${who}. ` +
    "Hay actividades no habilitadas o retiradas: cambiá las franjas con «!»."
  );
}
