"use client";

import { useId } from "react";

import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/ErrorState";

import { useAbsenceStatusToggle } from "../../hooks/useAbsenceStatusToggle";
import type { AbsenceStatus } from "../../types/absenceStatus";

/**
 * Lo que cambia al retirar un estado del catálogo de programación, o al volver a ofrecerlo (T-027).
 *
 * **La confirmación existe porque la acción no se ve donde se pulsa**: lo que cambia está en la
 * grilla y en su leyenda, no en esta tabla. Y el alcance es más ancho que en actividades —el
 * catálogo es global—, así que una baja acá le saca el estado a todas las campañas, no a una.
 * Confirman los dos sentidos, porque reponerlo también cambia lo que Planeación va a encontrar.
 *
 * El hook de la escritura vive acá adentro a propósito: el `Modal` no renderiza nada cerrado, así
 * que cerrar y volver a abrir deja el error de un intento anterior atrás, sin tener que limpiarlo.
 */
interface AbsenceStatusConfirmationProps {
  status: AbsenceStatus;
  /** Se llama con el estado que contestó el backend, ya con su `is_enabled` nuevo. */
  onToggled: (status: AbsenceStatus) => void;
  onCancel: () => void;
}

export function AbsenceStatusConfirmation({
  status,
  onToggled,
  onCancel,
}: AbsenceStatusConfirmationProps) {
  const titleId = useId();
  const { isSubmitting, error, toggle } = useAbsenceStatusToggle(status, onToggled);
  const isDisabling = status.is_enabled;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="panel max-h-[85vh] w-[min(92vw,460px)] overflow-y-auto bg-[var(--bg)] px-[22px] py-5"
    >
      <h2 id={titleId} className="font-heading text-[22px] font-semibold uppercase leading-none">
        {isDisabling ? "Desactivar estado" : "Activar estado"}
      </h2>

      <div className="mt-4 flex flex-col gap-4">
        {/* Un 403, una caída de red o un 404 del estado que otra persona retiró mientras tanto: se
            muestra acá y el diálogo sigue abierto, así el cambio se puede reintentar o abandonar. */}
        {error !== null && <ErrorState message={error.message} />}

        <div className="flex flex-col gap-2 text-[13px] text-[var(--text)]">
          {isDisabling ? (
            <>
              <p>
                <strong>{status.name}</strong> deja de ofrecerse al programar,{" "}
                <strong>en todas las campañas</strong>: el catálogo de estados es del módulo entero,
                no de una campaña.
              </p>
              {/* Lo que el backend hace y lo que no: `_set_enabled` solo da vuelta la bandera. */}
              <p>
                Lo que ya está programado con él <strong>no se borra</strong>, y la leyenda de la
                grilla lo sigue mostrando marcado como deshabilitado para que esas franjas se puedan
                leer.
              </p>
              <p className="text-[var(--neutral-700)]">
                Sigue en el catálogo y se puede volver a activar cuando haga falta.
              </p>
            </>
          ) : (
            <>
              <p>
                <strong>{status.name}</strong> vuelve a ofrecerse al programar en todas las
                campañas, con la configuración que ya tiene.
              </p>
              <p className="text-[var(--neutral-700)]">
                Las semanas que se armaron mientras estuvo inactivo no cambian.
              </p>
            </>
          )}
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-[var(--divider)] pt-4">
          <Button type="button" variant="secondary" onClick={onCancel} disabled={isSubmitting}>
            Volver
          </Button>
          <Button type="button" onClick={toggle} disabled={isSubmitting}>
            {isSubmitting
              ? isDisabling
                ? "Desactivando…"
                : "Activando…"
              : isDisabling
                ? "Desactivar"
                : "Activar"}
          </Button>
        </div>
      </div>
    </div>
  );
}
