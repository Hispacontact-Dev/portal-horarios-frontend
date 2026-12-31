// El estado de datos del módulo: qué hay cargado, por clave.
//
// Es un `useReducer` y no una librería de caché a propósito. `docs/constitution.md` §1 y
// `AGENTS.md` piden justificar cualquier dependencia de estado o de fetching, y lo que estas
// pantallas necesitan —servir una clave ya vista al instante y revalidar detrás— entra en un
// reducer de cuarenta líneas.
//
// Dos cosas cacheadas, con la misma forma de entrada y las mismas tres transiciones:
//   - `weeks`, por `weekKey` (campaña + lunes + filtros);
//   - `activities`, por campaña — el catálogo que la cobertura necesita para saber qué suma.
//
// Y una tercera cosa que no es caché: `drafts`, los cambios sin guardar, indexados por la **misma**
// clave que la semana. Que compartan clave es lo que hace que cambiar de semana y volver devuelva el
// borrador donde estaba, y que el de una semana no se vea en otra.

import type { ClassifiedError } from "@/lib/api/errors";

import { EMPTY_DRAFT, type WeekDraft } from "../engine/draft";
import type { Activity } from "../types/activity";
import type { DayProgram, ProgramSegment, WeekProgram } from "../types/program";
import { isWeekKeyOfCampaign } from "./keys";

/**
 * Una entrada de la caché.
 *
 * `revalidating` es lo que separa "todavía no hay nada" de "hay algo servible y además estoy
 * pidiendo lo nuevo": sin ese campo las dos situaciones se verían igual y volver a una semana ya
 * vista mostraría un estado de carga que no hace falta.
 *
 * `error` convive con `data`: si falla la revalidación de algo que ya estaba cargado, se sigue
 * mostrando lo cargado y el fallo se avisa aparte. Tirar datos buenos por un fallo de red deja la
 * pantalla peor de lo que estaba.
 */
export interface CacheEntry<T> {
  data: T | null;
  error: ClassifiedError | null;
  revalidating: boolean;
  fetchedAt: number | null;
}

export interface OpsDataState {
  weeks: Record<string, CacheEntry<WeekProgram>>;
  activities: Record<string, CacheEntry<Activity[]>>;
  /**
   * Los borradores, por clave de semana. Viven acá y no en la entrada de la caché porque no se
   * revalidan ni se tiran con ella: una revalidación trae datos nuevos del servidor y el borrador
   * sigue encima, intacto.
   */
  drafts: Record<string, WeekDraft>;
  /**
   * Cuántas veces se invalidó cada campaña.
   *
   * Hace falta porque tirar una entrada no alcanza para que se vuelva a pedir: el efecto que lee
   * depende de la clave, y la clave no cambió. Esta revisión es la que entra en sus dependencias, así
   * que subirla es lo que dispara la lectura nueva de lo que esté en pantalla.
   */
  revisions: Record<string, number>;
}

/** Un día editado, como entra al borrador. */
export interface DraftDay {
  dayKey: string;
  segments: ProgramSegment[];
  baseUpdatedAt: string | null;
}

export type OpsDataAction =
  | { type: "week/request"; key: string }
  | { type: "week/resolve"; key: string; data: WeekProgram }
  | { type: "week/reject"; key: string; error: ClassifiedError }
  | { type: "activities/request"; key: string }
  | { type: "activities/resolve"; key: string; data: Activity[] }
  | { type: "activities/reject"; key: string; error: ClassifiedError }
  | { type: "draft/setDays"; key: string; days: readonly DraftDay[] }
  | { type: "draft/clearDay"; key: string; dayKey: string }
  | { type: "draft/discardWeek"; key: string }
  | { type: "week/patchDay"; key: string; day: DayProgram }
  | { type: "cache/invalidate"; campaignId: string };

export const INITIAL_OPS_DATA_STATE: OpsDataState = {
  weeks: {},
  activities: {},
  drafts: {},
  revisions: {},
};

function emptyEntry<T>(): CacheEntry<T> {
  return { data: null, error: null, revalidating: false, fetchedAt: null };
}

// Las tres transiciones, una sola vez: las dos cosas cacheadas se comportan igual.
function requested<T>(previous: CacheEntry<T>): CacheEntry<T> {
  // Lo que ya había se conserva: la petición es una revalidación mientras haya datos.
  return { ...previous, error: null, revalidating: true };
}

function resolved<T>(data: T): CacheEntry<T> {
  return { data, error: null, revalidating: false, fetchedAt: Date.now() };
}

function rejected<T>(previous: CacheEntry<T>, error: ClassifiedError): CacheEntry<T> {
  return { ...previous, error, revalidating: false };
}

export function opsDataReducer(state: OpsDataState, action: OpsDataAction): OpsDataState {
  switch (action.type) {
    case "week/request":
    case "week/resolve":
    case "week/reject": {
      const previous = state.weeks[action.key] ?? emptyEntry<WeekProgram>();
      const entry =
        action.type === "week/request"
          ? requested(previous)
          : action.type === "week/resolve"
            ? resolved(action.data)
            : rejected(previous, action.error);

      return { ...state, weeks: { ...state.weeks, [action.key]: entry } };
    }

    case "activities/request":
    case "activities/resolve":
    case "activities/reject": {
      const previous = state.activities[action.key] ?? emptyEntry<Activity[]>();
      const entry =
        action.type === "activities/request"
          ? requested(previous)
          : action.type === "activities/resolve"
            ? resolved(action.data)
            : rejected(previous, action.error);

      return { ...state, activities: { ...state.activities, [action.key]: entry } };
    }

    // Todos los días de una edición juntos: asignarle algo a una campaña entera es un solo cambio.
    case "draft/setDays": {
      const draft = state.drafts[action.key] ?? EMPTY_DRAFT;
      const days = { ...draft.days };
      const baseUpdatedAt = { ...draft.baseUpdatedAt };
      for (const day of action.days) {
        // `baseUpdatedAt` se escribe solo la primera vez que el día se toca: después, la versión
        // sobre la que se editó ya está fijada y volver a escribirla perdería el ancla del 409.
        if (!(day.dayKey in days)) baseUpdatedAt[day.dayKey] = day.baseUpdatedAt;
        days[day.dayKey] = day.segments;
      }
      return { ...state, drafts: { ...state.drafts, [action.key]: { days, baseUpdatedAt } } };
    }

    case "draft/clearDay": {
      const draft = state.drafts[action.key];
      if (draft === undefined) return state;

      const { [action.dayKey]: removedDay, ...days } = draft.days;
      const { [action.dayKey]: removedBase, ...baseUpdatedAt } = draft.baseUpdatedAt;
      void removedDay;
      void removedBase;

      return { ...state, drafts: { ...state.drafts, [action.key]: { days, baseUpdatedAt } } };
    }

    // Guardar no invalida la semana: lo que devolvió el servidor reemplaza ese día en la entrada
    // cacheada, con su `updated_at` nuevo. Releer la semana entera por un día guardado sería tirar
    // datos buenos y además parpadear.
    case "week/patchDay": {
      const entry = state.weeks[action.key];
      if (entry?.data == null) return state;

      const { day } = action;
      const data: WeekProgram = {
        ...entry.data,
        agents: entry.data.agents.map((agent) =>
          agent.agent_id === day.agent_id
            ? { ...agent, days: agent.days.map((it) => (it.date === day.date ? day : it)) }
            : agent,
        ),
      };

      return { ...state, weeks: { ...state.weeks, [action.key]: { ...entry, data } } };
    }

    // Publicar sí: cambia el estado de la semana, así que lo cacheado de esa campaña ya no sirve.
    // Los borradores NO se tocan — tirar trabajo sin guardar por publicar sería perderlo.
    case "cache/invalidate": {
      const weeks = Object.fromEntries(
        Object.entries(state.weeks).filter(([key]) => !isWeekKeyOfCampaign(key, action.campaignId)),
      );

      return {
        ...state,
        weeks,
        revisions: {
          ...state.revisions,
          [action.campaignId]: (state.revisions[action.campaignId] ?? 0) + 1,
        },
      };
    }

    case "draft/discardWeek": {
      if (state.drafts[action.key] === undefined) return state;

      const { [action.key]: removed, ...drafts } = state.drafts;
      void removed;

      return { ...state, drafts };
    }
  }
}
