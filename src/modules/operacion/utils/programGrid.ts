// Las filas de la grilla de programación (T-050): una por agente y día, con sus horas ya contadas.
//
// Lógica pura. Las franjas de la campaña salen de `buildSlots`; acá se agrupan para el encabezado.

import { dayScheduledHours, weekScheduledHours } from "../engine/hours";
import { isAlignedToSlot } from "../engine/slots";
import { minutesOf } from "../engine/time";
import type { IsoDate, Slot, SlotMinutes, TimeRange } from "../types/primitives";
import type { DayProgram, WeekProgram } from "../types/program";

export interface ProgramGridRow {
  key: string;
  fullName: string;
  day: DayProgram;
  /** Las horas programadas de ese día. */
  dayHours: number;
  /** El acumulado de la semana del agente: el mismo en todas sus filas. */
  weekHours: number;
}

/**
 * Las filas de un día, o de la semana entera si `date` es `null`.
 *
 * Con la semana entera van **por día y después por agente**, que es el orden de las primeras
 * columnas de la tabla: se lee el lunes completo y después el martes. Un agente sin nada programado
 * también tiene su fila, con las horas en cero: es donde se lo va a programar.
 */
export function programGridRows(week: WeekProgram, date: IsoDate | null): ProgramGridRow[] {
  const agents = week.agents.map((agent) => ({ agent, weekHours: weekScheduledHours(agent) }));
  const dates =
    date !== null
      ? [date]
      : [...new Set(week.agents.flatMap((agent) => agent.days.map((day) => day.date)))].sort();

  return dates.flatMap((current) =>
    agents.flatMap(({ agent, weekHours }): ProgramGridRow[] => {
      const day = agent.days.find((it) => it.date === current);
      if (day === undefined) return [];
      return [
        {
          key: `${agent.agent_id}|${current}`,
          fullName: agent.full_name,
          day,
          dayHours: dayScheduledHours(day),
          weekHours,
        },
      ];
    }),
  );
}

/** Una hora del encabezado, con las franjas que empiezan en ella. */
export interface SlotHourGroup {
  /** "07:00". */
  label: string;
  slots: Slot[];
}

/**
 * Las franjas agrupadas por la hora en la que empiezan (T-051).
 *
 * Una franja de media hora que empieza 07:30 es de las 07:00. Con franjas de 60 minutos cada grupo
 * tiene una sola, y con un intervalo que no divide la hora los grupos quedan de distinto tamaño: es
 * lo que corresponde, porque el agrupado sigue al reloj y no al intervalo.
 */
export function slotHourGroups(slots: readonly Slot[]): SlotHourGroup[] {
  const groups: SlotHourGroup[] = [];
  for (const slot of slots) {
    const label = `${slot.slot_start.slice(0, 2)}:00`;
    const last = groups[groups.length - 1];
    if (last?.label === label) last.slots.push(slot);
    else groups.push({ label, slots: [slot] });
  }
  return groups;
}

/**
 * Si todo lo programado de ese día cae en las franjas de la campaña.
 *
 * Deja de pasar cuando se cambian el horario o el intervalo después de programar: los tramos no se
 * reacomodan, así que uno de media hora no tiene columna propia en una grilla de 60 minutos. El
 * backend rechaza guardar ese día hasta que se corrija.
 */
export function fitsSlots(day: DayProgram, range: TimeRange, slotMinutes: SlotMinutes): boolean {
  // El descanso tapa los tramos del día: mientras descanse no hay nada que corregir.
  if (day.is_rest) return true;
  return day.segments.every(
    (segment) =>
      isAlignedToSlot(segment.start, range, slotMinutes) &&
      isAlignedToSlot(segment.end, range, slotMinutes) &&
      minutesOf(segment.end) <= minutesOf(range.end),
  );
}
