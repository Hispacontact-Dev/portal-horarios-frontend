"use client";

import { useState } from "react";

import type { ClassifiedError } from "@/lib/api/errors";
import { useAsyncAction } from "@/lib/hooks/useAsyncAction";

import { reorderActivities } from "../api/activities";
import { useOpsData } from "../store/OpsDataProvider";
import type { Activity } from "../types/activity";
import { moveActivityInOrder, sortActivitiesByOrder } from "../utils/activitiesFilters";

/**
 * El orden del catálogo de actividades de una campaña (T-026).
 *
 * Recibe el catálogo **completo** de la campaña y no la vista filtrada: `PATCH …/actividades/orden`
 * exige todas las actividades, deshabilitadas incluidas, y una lista recortada vuelve como 422. Que
 * la pantalla no deje reordenar con filtros puestos es decisión de la pantalla; acá lo que se
 * garantiza es que lo que viaja describe el catálogo entero.
 *
 * **El movimiento se pinta antes de que conteste el backend.** Reordenar con el mouse o con los
 * botones tiene que responder en el acto; esperar la red haría que la fila volviera a su lugar y
 * saltara después. Si el guardado falla, el catálogo vuelve al orden anterior y el error queda
 * disponible para mostrarlo.
 *
 * Al guardar bien, el catálogo que contestó el backend entra en la misma caché que leen la tabla, la
 * leyenda y la cobertura, así que el orden nuevo les llega sin una lectura extra.
 *
 * ```tsx
 * const reorder = useActivityReorder(campaign.id, activities);
 * ```
 */
export interface ActivityReorderState {
  /** Hay un orden viajando: las asas se bloquean para no encadenar dos envíos. */
  isSubmitting: boolean;
  /** Lo que contestó el backend si el guardado falló, o `null`. El orden ya volvió para atrás. */
  error: ClassifiedError | null;
  /**
   * El catálogo como hay que pintarlo ahora mismo: el orden optimista mientras el guardado viaja, y
   * el de la caché cuando no hay nada en vuelo.
   */
  activities: readonly Activity[];
  /**
   * Mueve una actividad `offset` lugares dentro del catálogo: `-1` la sube, `1` la baja.
   *
   * No hace nada si no tiene a dónde ir —la primera hacia arriba, la última hacia abajo— o si ya hay
   * un envío en curso.
   */
  move: (activityId: string, offset: number) => void;
  /** Deja `activityId` en el lugar que hoy ocupa `targetId`. Es lo que usa el arrastrar y soltar. */
  moveTo: (activityId: string, targetId: string) => void;
  /** Descarta el error para que el aviso se pueda cerrar sin recargar la pantalla. */
  dismissError: () => void;
}

export function useActivityReorder(
  campaignId: string,
  activities: readonly Activity[],
): ActivityReorderState {
  const { dispatch } = useOpsData();
  // El orden que se está mostrando mientras el guardado viaja, o `null` si no hay ninguno en vuelo.
  // Guarda las actividades ya renumeradas, no solo los ids: así lo que se pinta no depende de que la
  // caché se haya actualizado todavía.
  const [optimistic, setOptimistic] = useState<readonly Activity[] | null>(null);
  // `useAsyncAction` no tiene forma de volver a `idle`, así que el aviso se cierra acá. Se vuelve a
  // abrir solo con un envío nuevo, que es cuando hay un error nuevo que contar.
  const [isErrorDismissed, setErrorDismissed] = useState(false);
  const { state, submit } = useAsyncAction((activityIds: readonly string[]) =>
    reorderActivities(campaignId, activityIds),
  );

  const current = optimistic ?? activities;

  function apply(activityIds: string[]) {
    setErrorDismissed(false);
    const byId = new Map(current.map((activity) => [activity.id, activity]));
    // Se renumera por posición, que es exactamente lo que va a hacer el backend: así el optimista y
    // la respuesta describen el mismo orden y el cambio no parpadea al llegar.
    setOptimistic(
      activityIds.map((id, position) => ({ ...byId.get(id)!, sort_order: position })),
    );

    void submit(activityIds).then((reordered) => {
      // `undefined` es el envío que falló o se canceló. El orden vuelve atrás soltando el optimista:
      // debajo está el de la caché, que es el último que el backend confirmó.
      if (reordered === undefined) {
        setOptimistic(null);
        return;
      }

      // El backend devuelve el catálogo entero ya ordenado: entra en la caché compartida y el
      // optimista se suelta recién ahí, para que la tabla no pase por el orden viejo en el medio.
      dispatch({ type: "activities/resolve", key: campaignId, data: reordered });
      setOptimistic(null);
    });
  }

  function move(activityId: string, offset: number) {
    if (state.status === "submitting") return;
    const activityIds = moveActivityInOrder(current, activityId, offset);
    if (activityIds !== null) apply(activityIds);
  }

  function moveTo(activityId: string, targetId: string) {
    if (state.status === "submitting" || activityId === targetId) return;

    const ordered = sortActivitiesByOrder(current);
    const from = ordered.findIndex((activity) => activity.id === activityId);
    const to = ordered.findIndex((activity) => activity.id === targetId);
    if (from === -1 || to === -1) return;

    move(activityId, to - from);
  }

  return {
    isSubmitting: state.status === "submitting",
    error: state.status === "error" && !isErrorDismissed ? state.error : null,
    activities: current,
    move,
    moveTo,
    dismissError: () => setErrorDismissed(true),
  };
}
