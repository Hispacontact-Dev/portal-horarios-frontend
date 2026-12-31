// El borrador de la grilla: los cambios que todavía no se guardaron.
//
// Es lógica pura y vive acá, no en `store/`, porque el store se apoya en estas definiciones y no al
// revés: `engine/` es la hoja de la que todos cuelgan.
//
// La unidad del borrador es el **agente-día completo**, la misma que la escritura
// (`PUT /programacion/guardar`, C-01). No es por celda a propósito: un borrador con una granularidad
// distinta a la del guardado obligaría a recomponer el día al enviarlo, y ahí es donde se pierden
// tramos.

import type { AgentWeekProgram, ProgramSegment, WeekProgram } from "../types/program";

/** La clave de un agente-día: `"a1:2026-12-01"`. Es la misma que usa el historial del backend. */
export function dayKey(agentId: string, date: string): string {
  return `${agentId}:${date}`;
}

export interface WeekDraft {
  /** Los segmentos tocados y sin guardar, por agente-día. Un día que no está acá no fue tocado. */
  days: Record<string, ProgramSegment[]>;
  /**
   * El `updated_at` que entregó la lectura cuando ese día se tocó por primera vez.
   *
   * Se guarda al empezar a editar y no se vuelve a escribir: es lo que viaja como
   * `expected_updated_at` al guardar (Anexo A §5), así que tiene que ser la versión sobre la que la
   * persona editó. Si se refrescara con cada revalidación, el guardado pisaría sin darse cuenta el
   * cambio de otra persona, que es justo lo que el 409 existe para evitar.
   */
  baseUpdatedAt: Record<string, string | null>;
}

export const EMPTY_DRAFT: WeekDraft = { days: {}, baseUpdatedAt: {} };

/** Los agente-día con cambios sin guardar. */
export function draftDayKeys(draft: WeekDraft | null): string[] {
  return draft === null ? [] : Object.keys(draft.days);
}

// Lo último que se mezcló de cada agente, por el agente que devolvió el servidor. Débil: se va solo
// cuando la semana se vuelve a leer.
const lastMerged = new WeakMap<AgentWeekProgram, AgentWeekProgram>();

/**
 * El agente con sus días del borrador, conservando la referencia de todo lo que no cambió.
 *
 * El que no tiene nada tocado es el mismo del servidor, y el que ya estaba tocado es el mismo de la
 * mezcla anterior: solo el agente que se acaba de editar sale con un objeto nuevo.
 */
function mergeAgent(agent: AgentWeekProgram, draft: WeekDraft): AgentWeekProgram {
  const previous = lastMerged.get(agent) ?? agent;

  const days = agent.days.map((day, index) => {
    const segments = draft.days[dayKey(agent.agent_id, day.date)];
    if (segments === undefined) return day;
    const before = previous.days[index]!;
    return before.segments === segments ? before : { ...day, segments };
  });

  const isSame = (other: AgentWeekProgram) => days.every((day, index) => day === other.days[index]);
  if (isSame(agent)) return agent;
  if (isSame(previous)) return previous;

  const merged = { ...agent, days };
  lastMerged.set(agent, merged);
  return merged;
}

/**
 * La semana con el borrador puesto encima: lo que la pantalla tiene que mostrar y de lo que salen
 * los derivados (horas, acumulado y cobertura reflejan lo que se está editando, no lo guardado).
 *
 * Sin borrador devuelve **la misma referencia**, no una copia: los selectores memoizan por identidad
 * de `week`, y una copia nueva en cada render les haría recalcular toda la semana para nada. Con
 * borrador vale lo mismo por agente y por día, que es de lo que depende pintar solo la fila editada.
 */
export function applyDraft(week: WeekProgram, draft: WeekDraft | null): WeekProgram {
  if (draft === null || Object.keys(draft.days).length === 0) return week;

  return { ...week, agents: week.agents.map((agent) => mergeAgent(agent, draft)) };
}
