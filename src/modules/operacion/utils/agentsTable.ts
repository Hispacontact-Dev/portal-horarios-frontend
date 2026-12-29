// Orden y paginación de la lista de agentes (T-013).
//
// Vive acá y no en `engine/` por el mismo criterio que `utils/format.ts`: no deriva nada del
// dominio —no hay regla de negocio en "ordenar por nombre"—, reacomoda lo que la respuesta ya
// trajo.
//
// **Se resuelve en cliente porque el contrato no lo ofrece.** `GET /agentes` acepta `campaign_id` y
// `status` y nada más (Anexo A §4): no hay parámetro de orden, no hay página y la respuesta es un
// arreglo pelado, así que el conteo total es su largo. Mismo razonamiento que la búsqueda de
// `AgentMultiSelect`, que se filtra acá por la misma ausencia.

import type { Agent } from "../types/agent";

/**
 * Cuántas filas entran en una página.
 *
 * Veinticinco y no diez: el seed del backend trae veinticuatro agentes (acuerdo §7.6), así que una
 * campaña de demostración entra completa y la paginación recién aparece con volumen de verdad.
 */
export const AGENTS_PAGE_SIZE = 25;

/**
 * Las columnas por las que se puede ordenar.
 *
 * **La campaña no está**, aunque sea una columna de la tabla: esta vista muestra una campaña por
 * vez (el combo de campaña activa es T-022), así que el valor es el mismo en todas las filas y
 * ordenar por él no haría nada. Cuando la lista pueda abarcar varias campañas, la columna entra
 * acá y nada más.
 */
export type AgentSortColumn =
  | "full_name"
  | "status"
  | "activities"
  | "weekly_contracted_hours"
  | "user_id";

export type SortDirection = "asc" | "desc";

export interface AgentSort {
  column: AgentSortColumn;
  direction: SortDirection;
}

// El maestro se lee por nombre: es el dato por el que se busca a alguien en una lista de personas.
export const DEFAULT_AGENT_SORT: AgentSort = { column: "full_name", direction: "asc" };

// `sensitivity: "base"` iguala acentos y mayúsculas (José y jose quedan juntos) y `numeric` ordena
// "Agente 2" antes de "Agente 10", que es lo que alguien espera al ver nombres numerados.
const collator = new Intl.Collator("es", { sensitivity: "base", numeric: true });

// Activos primero en ascendente: es el estado con el que se trabaja, y el inactivo se conserva en
// el maestro justamente para no perderlo de los históricos, no para encabezar la lista.
const STATUS_RANK: Record<Agent["status"], number> = { active: 0, inactive: 1 };

function compareAscending(column: AgentSortColumn, a: Agent, b: Agent): number {
  switch (column) {
    case "full_name":
      return collator.compare(a.full_name, b.full_name);
    case "status":
      return STATUS_RANK[a.status] - STATUS_RANK[b.status];
    case "activities":
      return a.allowed_activity_ids.length - b.allowed_activity_ids.length;
    case "weekly_contracted_hours":
      return a.weekly_contracted_hours - b.weekly_contracted_hours;
    case "user_id":
      // Los nulos ya quedaron resueltos en `sortAgents`: acá los dos lados tienen texto.
      return collator.compare(a.user_id ?? "", b.user_id ?? "");
  }
}

/**
 * La lista ordenada, sin tocar la original.
 *
 * Ordena **toda** la lista y no la página visible: con el orden aplicado después del recorte, la
 * primera página mostraría los primeros veinticinco que contestó el backend ordenados entre sí, que
 * no son los primeros veinticinco de la lista. Por eso el recorte es siempre el último paso.
 */
export function sortAgents(agents: readonly Agent[], sort: AgentSort): Agent[] {
  const factor = sort.direction === "asc" ? 1 : -1;

  return [...agents].sort((a, b) => {
    // Un agente sin usuario del portal va al final en los dos sentidos: `user_id` nulo es "este
    // dato falta" (C-06 sigue abierta y el alta no puede exigirlo), no un valor que se ordene. Por
    // eso se decide antes de aplicar el sentido, que es lo único que invierte el resto.
    if (sort.column === "user_id") {
      const missing = Number(a.user_id === null) - Number(b.user_id === null);
      if (missing !== 0) return missing;
    }

    const primary = compareAscending(sort.column, a, b) * factor;
    if (primary !== 0) return primary;

    // Desempate por nombre: dos agentes con las mismas horas contratadas salen alfabéticos y no en
    // el orden en que vino la respuesta, que cambia entre pedidos.
    return collator.compare(a.full_name, b.full_name);
  });
}

/**
 * El siguiente orden al pulsar la cabecera de una columna.
 *
 * La misma columna invierte el sentido; una columna nueva arranca ascendente. Que el primer clic
 * sea siempre ascendente es lo que hace que la cabecera se pueda pulsar sin mirar: el resultado no
 * depende de en qué sentido quedó la columna anterior.
 */
export function nextAgentSort(current: AgentSort, column: AgentSortColumn): AgentSort {
  if (current.column !== column) return { column, direction: "asc" };
  return { column, direction: current.direction === "asc" ? "desc" : "asc" };
}

/** Cuántas páginas hacen falta. Siempre al menos una, aunque la lista esté vacía. */
export function pageCountOf(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(total / pageSize));
}

/** Las filas de una página, con `page` empezando en 1. */
export function pageOf<T>(items: readonly T[], page: number, pageSize: number): T[] {
  const start = (page - 1) * pageSize;
  return items.slice(start, start + pageSize);
}

export interface PageRange {
  /** Primera fila de la página, contando desde 1. */
  from: number;
  /** Última fila de la página. */
  to: number;
}

/**
 * El rango que ocupa la página dentro del total, para el "26–50 de 112" del pie.
 *
 * Una lista vacía devuelve `0–0`: no hay fila primera que anunciar, y el pie ni se dibuja.
 */
export function pageRangeOf(total: number, page: number, pageSize: number): PageRange {
  if (total === 0) return { from: 0, to: 0 };
  const from = (page - 1) * pageSize + 1;
  return { from, to: Math.min(page * pageSize, total) };
}
