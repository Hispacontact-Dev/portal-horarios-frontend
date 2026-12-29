"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { classifyError, type ClassifiedError } from "@/lib/api/errors";
import type { AsyncResourceState } from "@/lib/hooks/useAsyncResource";

import { getWeekProgram } from "../api/program";
import { useOpsData } from "../store/OpsDataProvider";
import { weekKey } from "../store/keys";
import type { ProgramFilters, WeekProgram } from "../types/program";

export interface UseWeekProgramResult {
  /** La misma forma que `useAsyncResource`, para que `ErrorState` y `EmptyState` sirvan sin cambios. */
  state: AsyncResourceState<WeekProgram>;
  /** La clave de esta semana en la caché: con ella se indexa también su borrador. */
  key: string;
  /** Hay datos en pantalla y además se está pidiendo la versión nueva. */
  isRevalidating: boolean;
  /** Falló la revalidación de algo que ya estaba cargado: se avisa sin tirar lo que se ve. */
  revalidateError: ClassifiedError | null;
  refresh: () => void;
}

/**
 * La semana de programación de una campaña, cacheada por clave.
 *
 * Qué resuelve, y por qué no alcanza `useAsyncResource`: ese hook no guarda nada entre montajes y,
 * mientras pide, conserva en `state.data` lo último que cargó — que al cambiar de semana o de
 * campaña es **la clave anterior**. Acá los datos solo pueden salir de `state.weeks[key]`, así que
 * una clave nunca puede mostrar los datos de otra: es estructural, no una precaución.
 *
 * Política: sin TTL. Una clave ya vista se pinta al instante y se revalida en segundo plano; una
 * clave nueva arranca en estado de carga.
 *
 * No replica el tope de reintentos del chasis (`MAX_RETRY_COUNT`): acá reintentar es `refresh`, y
 * `retryCount` viaja en 0 para completar la forma del tipo.
 */
export function useWeekProgram(campaignId: string, weekStart: string): UseWeekProgramResult {
  const { state: data, dispatch } = useOpsData();
  const [attempt, setAttempt] = useState(0);

  const key = useMemo(() => {
    const filters: ProgramFilters = {
      campaign_id: campaignId,
      week_start: weekStart,
      date: null,
      agent_id: null,
      activity_id: null,
    };
    return weekKey(filters);
  }, [campaignId, weekStart]);

  const entry = data.weeks[key];
  // Sube cuando algo invalidó la campaña (publicar). Entra en las dependencias del efecto porque la
  // clave no cambia y sin esto la lectura nueva no se dispararía.
  const revision = data.revisions[campaignId] ?? 0;

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    const filters: ProgramFilters = {
      campaign_id: campaignId,
      week_start: weekStart,
      date: null,
      agent_id: null,
      activity_id: null,
    };

    dispatch({ type: "week/request", key });

    getWeekProgram(filters, controller.signal)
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
  }, [campaignId, weekStart, key, attempt, revision, dispatch]);

  const refresh = useCallback(() => setAttempt((value) => value + 1), []);

  const state = useMemo<AsyncResourceState<WeekProgram>>(() => {
    if (entry?.data != null) {
      const week = entry.data;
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
