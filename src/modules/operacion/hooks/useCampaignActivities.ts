"use client";

import { useEffect, useMemo, useState } from "react";

import { classifyError, type ClassifiedError } from "@/lib/api/errors";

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
 *
 * `error` y `reload` existen para las pantallas que **sí** tienen que rendir cuentas de esta
 * lectura. La lista de agentes (T-013) es la primera: sin catálogo no puede mostrar el nombre ni el
 * color de las actividades habilitadas, y callarse dejaría a Planeación mirando un conteo sin saber
 * que falta un dato. Son opcionales de leer: quien solo desestructura `activities` sigue
 * comportándose igual que antes.
 */
export interface CampaignActivities {
  activities: readonly Activity[];
  /** La primera lectura está en viaje: todavía no hay catálogo ni error. */
  isLoading: boolean;
  /** El error de la última lectura, o `null` si no falló. */
  error: ClassifiedError | null;
  /** Vuelve a pedir el catálogo de esta campaña. */
  reload: () => void;
}

export function useCampaignActivities(campaignId: string): CampaignActivities {
  const { state, dispatch } = useOpsData();
  const entry = state.activities[campaignId];
  const [attempt, setAttempt] = useState(0);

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
    // `attempt` es lo que vuelve a disparar la lectura: la clave de caché no cambió, así que sin él
    // un reintento sobre la misma campaña no pediría nada.
  }, [campaignId, attempt, dispatch]);

  const activities = useMemo(() => entry?.data ?? [], [entry]);

  return {
    activities,
    isLoading: entry?.data == null && entry?.error == null,
    error: entry?.error ?? null,
    // `activities/request` limpia el error de la entrada, así que el reintento vuelve a pasar por
    // el estado de carga en vez de mostrar el error viejo junto al catálogo nuevo.
    reload: () => setAttempt((value) => value + 1),
  };
}
