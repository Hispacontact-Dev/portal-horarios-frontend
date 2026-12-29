"use client";

import type { ClassifiedError } from "@/lib/api/errors";
import { useAsyncAction } from "@/lib/hooks/useAsyncAction";

import { setAbsenceStatusEnabled } from "../api/absenceStatuses";
import type { AbsenceStatus } from "../types/absenceStatus";

/**
 * Retirar un estado del catálogo de programación, o volver a ofrecerlo (T-027).
 *
 * Va por `PATCH …/disable` y `…/enable`, que son endpoints propios: `AbsenceStatusUpdate` no admite
 * `is_enabled`, así que esto no pasa por el formulario ni por `buildAbsenceStatusUpdate`. Lo que se
 * manda no es una edición, es una operación. Mismo molde que `useActivityStatusToggle`.
 *
 * ```tsx
 * const toggle = useAbsenceStatusToggle(status, onToggled);
 * ```
 */
export interface AbsenceStatusToggleState {
  isSubmitting: boolean;
  /** Lo que contestó el backend si el cambio falló, para mostrarlo sin cerrar la confirmación. */
  error: ClassifiedError | null;
  toggle: () => void;
}

export function useAbsenceStatusToggle(
  status: AbsenceStatus,
  onToggled: (status: AbsenceStatus) => void,
): AbsenceStatusToggleState {
  const { state, submit } = useAsyncAction((isEnabled: boolean) =>
    setAbsenceStatusEnabled(status.id, isEnabled),
  );

  function toggle() {
    void submit(!status.is_enabled).then((updated) => {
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
