"use client";

import type { ClassifiedError } from "@/lib/api/errors";
import { useAsyncAction } from "@/lib/hooks/useAsyncAction";

import { disableShiftTemplate, enableShiftTemplate } from "../api/shifts";
import type { ShiftTemplate } from "../types/shift";

/**
 * Sacar una plantilla de turno de circulación, o volver a ofrecerla (T-031).
 *
 * Va por `PATCH /turnos/{id}/disable` y `…/enable`, que son endpoints propios y sin cuerpo —la
 * operación la dice la ruta (C-11)—, así que esto no pasa por ningún formulario: lo que se manda no
 * es una edición, es una operación. Mismo molde que `useAbsenceStatusToggle`.
 *
 * La diferencia con aquel es dónde se elige el sentido: `absenceStatuses` expone un solo
 * `setAbsenceStatusEnabled(id, isEnabled)` y `shifts` expone las dos funciones por separado, así que
 * el reparto se hace acá y la pantalla sigue viendo un único `toggle()`.
 *
 * ```tsx
 * const toggle = useShiftTemplateToggle(template, onToggled);
 * ```
 */
export interface ShiftTemplateToggleState {
  isSubmitting: boolean;
  /** Lo que contestó el backend si el cambio falló, para mostrarlo sin cerrar la confirmación. */
  error: ClassifiedError | null;
  toggle: () => void;
}

export function useShiftTemplateToggle(
  template: ShiftTemplate,
  onToggled: (template: ShiftTemplate) => void,
): ShiftTemplateToggleState {
  const { state, submit } = useAsyncAction((isEnabled: boolean) =>
    isEnabled ? enableShiftTemplate(template.id) : disableShiftTemplate(template.id),
  );

  function toggle() {
    void submit(!template.is_enabled).then((updated) => {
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
