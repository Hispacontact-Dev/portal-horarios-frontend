"use client";

import { useEffect, useMemo } from "react";

import { classifyError } from "@/lib/api/errors";

import { listActivities } from "../api/activities";
import { useOpsData } from "../store/OpsDataProvider";
import type { Activity } from "../types/activity";

/**
 * Las actividades de una campaña, cacheadas por campaña.
 *
 * Las necesita la cobertura: qué actividad suma y con qué nombre sale de este catálogo, no de la
 * programación. Va en la misma caché que la semana para que volver a una campaña ya vista no haga
 * parpadear el resumen mientras el catálogo se vuelve a pedir.
 *
 * Devuelve el arreglo directamente —vacío mientras no haya nada— porque quien lo consume es un
 * cálculo derivado, no una pantalla: una cobertura sin catálogo no es un error, es una tabla sin
 * filas todavía.
 */
export function useCampaignActivities(campaignId: string): {
  activities: readonly Activity[];
  isLoading: boolean;
} {
  const { state, dispatch } = useOpsData();
  const entry = state.activities[campaignId];

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    dispatch({ type: "activities/request", key: campaignId });

    listActivities(campaignId, controller.signal)
      .then((activities) => {
        if (!cancelled) dispatch({ type: "activities/resolve", key: campaignId, data: activities });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const classified = classifyError(err);
        if (classified === null) return;
        dispatch({ type: "activities/reject", key: campaignId, error: classified });
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [campaignId, dispatch]);

  const activities = useMemo(() => entry?.data ?? [], [entry]);

  return { activities, isLoading: entry?.data == null && entry?.error == null };
}
