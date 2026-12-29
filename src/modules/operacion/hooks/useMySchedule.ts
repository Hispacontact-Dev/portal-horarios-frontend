"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { classifyError, type ClassifiedError } from "@/lib/api/errors";
import type { AsyncResourceState } from "@/lib/hooks/useAsyncResource";

import { getMySchedule } from "../api/program";
import { useOpsData } from "../store/OpsDataProvider";
import { myScheduleKey } from "../store/keys";
import type { WeekProgram } from "../types/program";

export interface UseMyScheduleResult {
  /** La misma forma que `useWeekProgram`, para que la vista use `ErrorState` y `EmptyState` igual. */
  state: AsyncResourceState<WeekProgram>;
  key: string;
  isRevalidating: boolean;
  revalidateError: ClassifiedError | null;
  refresh: () => void;
}

/**
 * La semana publicada del agente autenticado, cacheada por clave.
 *
 * Hermano de `useWeekProgram` y a propósito no una variante suya con un parámetro más: lo que
 * cambia no es un filtro, es quién pregunta. Acá no hay campaña que elegir (sale del token), no hay
 * borrador que indexar y no hay revalidación por publicación — publicar lo hace Planeación, en otra
 * sesión. Meter las dos cosas en un hook sería un `if` por rol en el medio de la caché.
 *
 * Comparte el slice `weeks` del store porque guarda el mismo `WeekProgram`: la clave `@mine` lo
 * mantiene separado de las semanas de la grilla (ver `store/keys.ts`).
 *
 * Los errores de negocio de `/mi-horario` (403 semana sin publicar, 404 cuenta sin vincular, 409
 * cuenta vinculada dos veces) llegan ya traducidos desde `getMySchedule`: acá solo se clasifican.
 */
export function useMySchedule(weekStart: string): UseMyScheduleResult {
  const { state: data, dispatch } = useOpsData();
  const [attempt, setAttempt] = useState(0);

  const key = useMemo(() => myScheduleKey(weekStart), [weekStart]);
  const entry = data.weeks[key];

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    dispatch({ type: "week/request", key });

    getMySchedule(weekStart, controller.signal)
      .then((week) => {
        if (!cancelled) dispatch({ type: "week/resolve", key, data: week });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const classified = classifyError(err);
        // `null` es un abort o un 401 que el chasis ya manejó: no se pinta dos veces.
        if (classified === null) return;
        dispatch({ type: "week/reject", key, error: classified });
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [weekStart, key, attempt, dispatch]);

  const refresh = useCallback(() => setAttempt((value) => value + 1), []);

  const state = useMemo<AsyncResourceState<WeekProgram>>(() => {
    if (entry?.data != null) {
      const week = entry.data;
      // Sin filas no es una semana vacía: es que el backend no encontró al agente de esta cuenta.
      return week.agents.length === 0
        ? { status: "empty", data: week, error: null, emptyReason: "no_data" }
        : { status: "success", data: week, error: null };
    }
    if (entry?.error != null) {
      return { status: "error", data: null, error: entry.error, retryCount: 0 };
    }
    return { status: "loading", data: null, error: null };
  }, [entry]);

  return {
    state,
    key,
    isRevalidating: entry?.data != null && entry.revalidating,
    revalidateError: entry?.data != null ? entry.error : null,
    refresh,
  };
}
