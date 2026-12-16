"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import {
  DEFAULT_ACTIVITY_STATUS_FILTER,
  isActivityStatusFilter,
  type ActivityClientFilters,
  type ActivityStatusFilter,
} from "../utils/activitiesFilters";

/**
 * Los filtros del catálogo de actividades, guardados en la URL (T-023).
 *
 * **La URL es la única persistencia**, igual que en el maestro de agentes: lo único que el frontend
 * guarda por su cuenta es la sesión, y de paso la pantalla queda compartible. La campaña no está
 * acá —es el alcance del módulo y vive en `OpsCampaignProvider` (T-022)—, así que estos dos filtros
 * **sobreviven al cambio de campaña**: "las inactivas que se llaman 'descanso'" es una pregunta que
 * vale en cualquier campaña.
 *
 * Se reimplementa en vez de reutilizar `useAgentsFilters` porque ese devuelve los filtros del
 * maestro —estado del agente, actividad habilitada, identificador de portal— y compartirlos ataría
 * dos pantallas que no tienen por qué cambiar juntas (T-001 §1.2, reutilización por copia).
 *
 * ```tsx
 * const { filters, clientFilters, draftQuery, setDraftQuery } = useActivitiesFilters();
 * ```
 */
const QUERY_DEBOUNCE_MS = 300;

// El nombre de una actividad entra de sobra; el tope está para que nadie pegue un texto largo en la
// URL. Mismo criterio y mismo valor que la búsqueda del maestro.
const MAX_QUERY_LENGTH = 80;

export interface ActivitiesFilters {
  status: ActivityStatusFilter;
  /** El texto de búsqueda ya aplicado, sin espacios en los bordes. */
  query: string;
}

export interface ActivitiesFiltersState {
  filters: ActivitiesFilters;
  /** Los dos filtros listos para `filterActivities`. */
  clientFilters: ActivityClientFilters;
  /**
   * Lo tipeado en el buscador, que puede ir por delante de `filters.query` mientras corre la pausa.
   * El campo de texto se controla con esto, no con el filtro aplicado.
   */
  draftQuery: string;
  setDraftQuery: (value: string) => void;
  setStatus: (status: ActivityStatusFilter) => void;
  /** Si hay alguno de los dos puesto: enciende el botón de limpiar. */
  hasFilters: boolean;
  /** Vuelve estado y búsqueda al valor por omisión. No toca la campaña del módulo. */
  clear: () => void;
}

export function useActivitiesFilters(): ActivitiesFiltersState {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // La escritura va como transición: tipear no espera a que la URL se actualice.
  const [, startTransition] = useTransition();

  const params = searchParams.toString();

  // Los params vigentes en una referencia y no en la clausura de `navigate`: es lo que mantiene
  // estable `navigate` y lo que hace que la pausa del buscador no revierta un cambio de estado
  // hecho mientras corría.
  const paramsRef = useRef(params);
  useEffect(() => {
    paramsRef.current = params;
  }, [params]);

  const filters = useMemo<ActivitiesFilters>(() => {
    const current = new URLSearchParams(params);
    const status = current.get("estado");
    return {
      // Un `estado` que no es ninguno de los tres cae en el por omisión: la URL la escribe
      // cualquiera, y un valor inservible no puede dejar el catálogo sin filtro.
      status: isActivityStatusFilter(status) ? status : DEFAULT_ACTIVITY_STATUS_FILTER,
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

  const clientFilters = useMemo<ActivityClientFilters>(
    () => ({ query: filters.query, status: filters.status }),
    [filters.query, filters.status],
  );

  return {
    filters,
    clientFilters,
    draftQuery,
    setDraftQuery,
    // El por omisión no se escribe en la URL: así el enlace más corto es el de la vista como se
    // abre, y `?estado=enabled` no aparece sin que nadie lo haya elegido.
    setStatus: (status) =>
      navigate({ estado: status === DEFAULT_ACTIVITY_STATUS_FILTER ? null : status }),
    hasFilters: filters.status !== DEFAULT_ACTIVITY_STATUS_FILTER || filters.query !== "",
    clear: () => {
      setDraftQuery("");
      navigate({ estado: null, q: null });
    },
  };
}
