"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import type { AgentStatus } from "../types/agent";
import {
  agentStatusQuery,
  DEFAULT_AGENT_STATUS_FILTER,
  isAgentStatusFilter,
  type AgentClientFilters,
  type AgentStatusFilter,
} from "../utils/agentsFilters";

/**
 * Los filtros del maestro de agentes, guardados en la URL (T-014).
 *
 * **La URL es la única persistencia.** "Los filtros se conservan al recargar" se cumple así y no
 * con almacenamiento propio: lo único que el frontend guarda por su cuenta es la sesión, y de paso
 * la pantalla queda compartible —un enlace a "los inactivos de Ventas" es un enlace.
 *
 * Mismo criterio que `useAuditFilters` del portal de Junta: `replace` sin scroll para no llenar el
 * historial del navegador al mover un filtro, y el texto con una pausa para no navegar en cada
 * tecla. Se reimplementa en vez de reutilizarse porque ese hook devuelve los filtros de auditoría
 * —categorías, actores, rango de fechas— y el módulo no se cuelga de su dominio (T-001 §1.2).
 *
 * ```tsx
 * const { filters, clientFilters, statusQuery } = useAgentsFilters();
 * ```
 */
const QUERY_DEBOUNCE_MS = 300;

// Un nombre largo con apellidos entra de sobra; el tope está para que nadie pegue un documento
// entero en la URL.
const MAX_QUERY_LENGTH = 80;

export interface AgentsFilters {
  /**
   * La campaña elegida, tal como vino de la URL.
   *
   * Es una elección cruda: puede nombrar una campaña que ya no está en el catálogo —una
   * deshabilitada entre dos cargas, o un enlace viejo—, así que resolverla contra el catálogo es de
   * la vista, que es la que lo tiene.
   */
  campaignId: string | null;
  status: AgentStatusFilter;
  activityId: string | null;
  /** El texto de búsqueda ya aplicado, sin espacios en los bordes. */
  query: string;
}

export interface AgentsFiltersState {
  filters: AgentsFilters;
  /** Los dos filtros que se aplican sobre la respuesta, listos para `filterAgents`. */
  clientFilters: AgentClientFilters;
  /** El `status` que viaja a `GET /agentes`, o `null` para no filtrar por estado. */
  statusQuery: AgentStatus | null;
  /**
   * Lo tipeado en el buscador, que puede ir por delante de `filters.query` mientras corre la pausa.
   * El campo de texto se controla con esto, no con el filtro aplicado.
   */
  draftQuery: string;
  setDraftQuery: (value: string) => void;
  setCampaign: (campaignId: string) => void;
  setStatus: (status: AgentStatusFilter) => void;
  setActivity: (activityId: string | null) => void;
  /**
   * Si hay algo puesto además de la campaña.
   *
   * La campaña no cuenta: es el alcance de la consulta y siempre hay una elegida, así que contarla
   * dejaría el botón de limpiar siempre encendido y diría que el maestro está filtrado cuando lo
   * único que pasa es que se está mirando una campaña.
   */
  hasFilters: boolean;
  /** Vuelve estado, actividad y búsqueda al valor por omisión. Conserva la campaña. */
  clear: () => void;
}

export function useAgentsFilters(): AgentsFiltersState {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // La escritura de los filtros va como transición: tipear no espera a que la URL se actualice.
  const [, startTransition] = useTransition();

  const params = searchParams.toString();

  // Los params vigentes en una referencia, no en la clausura de `navigate`.
  //
  // Es lo que hace que `navigate` sea estable y que la pausa del buscador no revierta nada: el
  // temporizador se programa con los filtros de ese momento y dispara 300 ms después, cuando puede
  // haber cambiado el estado o la actividad. Leyendo los params al disparar, el texto se suma a lo
  // que haya en la URL en vez de sobrescribirla con una copia vieja.
  const paramsRef = useRef(params);
  useEffect(() => {
    paramsRef.current = params;
  }, [params]);

  const filters = useMemo<AgentsFilters>(() => {
    const current = new URLSearchParams(params);
    const status = current.get("estado");
    return {
      campaignId: current.get("campana"),
      // Un `estado` que no es ninguno de los tres cae en el por omisión: la URL la escribe
      // cualquiera, y un valor inservible no puede dejar la lista sin filtro de estado.
      status: isAgentStatusFilter(status) ? status : DEFAULT_AGENT_STATUS_FILTER,
      activityId: current.get("actividad"),
      query: (current.get("q") ?? "").trim().slice(0, MAX_QUERY_LENGTH),
    };
  }, [params]);

  const navigate = useCallback(
    (patch: Record<string, string | null>) => {
      const next = new URLSearchParams(paramsRef.current);
      for (const [key, value] of Object.entries(patch)) {
        if (value === null || value === "") next.delete(key);
        else next.set(key, value);
      }
      const query = next.toString();
      startTransition(() => {
        router.replace(query === "" ? pathname : `${pathname}?${query}`, { scroll: false });
      });
    },
    [pathname, router],
  );

  const [draftQuery, setDraftQuery] = useState(filters.query);

  // La URL puede cambiar sin pasar por el campo de texto: el botón de limpiar, el botón de atrás o
  // un enlace pegado. El borrador sigue a lo aplicado en esos casos.
  useEffect(() => {
    setDraftQuery(filters.query);
  }, [filters.query]);

  useEffect(() => {
    if (draftQuery.trim() === filters.query) return;
    const timer = setTimeout(() => {
      navigate({ q: draftQuery.trim().slice(0, MAX_QUERY_LENGTH) || null });
    }, QUERY_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [draftQuery, filters.query, navigate]);

  const clientFilters = useMemo<AgentClientFilters>(
    () => ({ query: filters.query, activityId: filters.activityId }),
    [filters.query, filters.activityId],
  );

  return {
    filters,
    clientFilters,
    statusQuery: agentStatusQuery(filters.status),
    draftQuery,
    setDraftQuery,
    // Cambiar de campaña suelta la actividad: las actividades pertenecen a una campaña (no hay
    // actividad sin campaña), así que la elegida no existe en la siguiente y dejaría la lista vacía
    // con el control en blanco. El estado y la búsqueda sí sobreviven: valen en cualquier campaña.
    setCampaign: (campaignId) => navigate({ campana: campaignId || null, actividad: null }),
    // El por omisión no se escribe en la URL: así el enlace más corto es el de la vista como se
    // abre, y `?estado=active` no aparece sin que nadie lo haya elegido.
    setStatus: (status) =>
      navigate({ estado: status === DEFAULT_AGENT_STATUS_FILTER ? null : status }),
    setActivity: (activityId) => navigate({ actividad: activityId }),
    hasFilters:
      filters.status !== DEFAULT_AGENT_STATUS_FILTER ||
      filters.activityId !== null ||
      filters.query !== "",
    clear: () => {
      setDraftQuery("");
      navigate({ estado: null, actividad: null, q: null });
    },
  };
}
