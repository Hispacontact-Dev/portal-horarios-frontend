// Las filas de la grilla de programación (T-050): una por agente y día, con sus horas ya contadas.
//
// Lógica pura. Las franjas de la campaña salen de `buildSlots`; acá se agrupan para el encabezado.

import { dayScheduledHours, weekScheduledHours } from "../engine/hours";
import { isAlignedToSlot } from "../engine/slots";
import { minutesOf } from "../engine/time";
import type { IsoDate, Slot, SlotMinutes, TimeRange } from "../types/primitives";
import type { AgentWeekProgram, DayProgram, WeekProgram } from "../types/program";

export interface ProgramGridRow {
  key: string;
  fullName: string;
  day: DayProgram;
  /** Las horas programadas de ese día. */
  dayHours: number;
  /** El acumulado de la semana del agente: el mismo en todas sus filas. */
  weekHours: number;
}

// Las filas ya armadas de cada agente, por fecha. La referencia del agente cambia cuando cambia algo
// de su semana (`applyDraft`), así que no hay que invalidarlas; débil, para que se vayan con él.
const rowsByAgent = new WeakMap<AgentWeekProgram, ReadonlyMap<IsoDate, ProgramGridRow>>();

/** La semana de un agente indexada por fecha: una fila por día, también en los que no tienen nada. */
function agentRows(agent: AgentWeekProgram): ReadonlyMap<IsoDate, ProgramGridRow> {
  const known = rowsByAgent.get(agent);
  if (known !== undefined) return known;

  const weekHours = weekScheduledHours(agent);
  const rows = new Map(
    agent.days.map((day): [IsoDate, ProgramGridRow] => [
      day.date,
      {
        key: `${agent.agent_id}|${day.date}`,
        fullName: agent.full_name,
        day,
        dayHours: dayScheduledHours(day),
        weekHours,
      },
    ]),
  );
  rowsByAgent.set(agent, rows);
  return rows;
}

/**
 * Las filas de los días pedidos.
 *
 * Con varios días van **por día y después por agente**, que es el orden de las primeras
 * columnas de la tabla: se lee el lunes completo y después el martes. Un agente sin nada programado
 * también tiene su fila, con las horas en cero: es donde se lo va a programar.
 *
 * Al editar un día, las filas de los demás agentes son **las mismas** de antes: la grilla las
 * reconoce y no las vuelve a pintar.
 */
export function programGridRows(week: WeekProgram, dates: readonly IsoDate[]): ProgramGridRow[] {
  const agents = week.agents.map(agentRows);

  return dates.flatMap((date) =>
    agents.flatMap((rows) => {
      const row = rows.get(date);
      return row === undefined ? [] : [row];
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
