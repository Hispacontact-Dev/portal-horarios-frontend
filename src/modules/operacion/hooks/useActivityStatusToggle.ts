"use client";

import type { ClassifiedError } from "@/lib/api/errors";
import { useAsyncAction } from "@/lib/hooks/useAsyncAction";

import { setActivityEnabled } from "../api/activities";
import type { Activity } from "../types/activity";

/**
 * Retirar una actividad del catálogo de la campaña, o volver a ofrecerla (T-024).
 *
 * Va por `PATCH …/disable` y `…/enable`, que son endpoints propios: `ActivityUpdate` no admite
 * `is_enabled`, así que esto no pasa por el formulario ni por `buildActivityUpdate`. Lo que se manda
 * no es una edición, es una operación.
 *
 * El manejo de la escritura lo trae `useAsyncAction` —doble click, clasificación del error y el 401
 * ya resueltos—; este hook solo decide a qué estado lleva el interruptor y le avisa a la vista con
 * la actividad que contestó el backend, no con una armada en cliente.
 *
 * ```tsx
 * const toggle = useActivityStatusToggle(campaign.id, activity, onToggled);
 * ```
 */
export interface ActivityStatusToggleState {
  isSubmitting: boolean;
  /** Lo que contestó el backend si el cambio falló, para mostrarlo sin cerrar la confirmación. */
  error: ClassifiedError | null;
  toggle: () => void;
}

export function useActivityStatusToggle(
  campaignId: string,
  activity: Activity,
  onToggled: (activity: Activity) => void,
): ActivityStatusToggleState {
  const { state, submit } = useAsyncAction((isEnabled: boolean) =>
    setActivityEnabled(campaignId, activity.id, isEnabled),
  );

  function toggle() {
    void submit(!activity.is_enabled).then((updated) => {
      // `undefined` es el envío que falló o se canceló: el error ya quedó en el estado de
      // `useAsyncAction` y la confirmación sigue abierta para reintentar o volver.
      if (updated !== undefined) onToggled(updated);
    });
  }

  return {
    isSubmitting: state.status === "submitting",
    error: state.status === "error" ? state.error : null,
    toggle,
  };
}
