"use client";

import { useId } from "react";

import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/ErrorState";

import { useActivityStatusToggle } from "../../hooks/useActivityStatusToggle";
import type { Activity } from "../../types/activity";

/**
 * Lo que cambia al retirar una actividad del catálogo, o al volver a ofrecerla (T-024).
 *
 * **La confirmación existe porque la acción no se ve donde se pulsa**: lo que cambia está en la
 * grilla de programación y en la paleta, no en esta tabla. Confirman los dos sentidos, porque
 * volver a ofrecer una actividad también cambia lo que Planeación va a encontrar al programar.
 *
 * El hook de la escritura vive acá adentro a propósito: el `Modal` no renderiza nada cerrado, así
 * que cerrar y volver a abrir deja el error de un intento anterior atrás, sin tener que limpiarlo.
 */
interface ActivityStatusConfirmationProps {
  campaignId: string;
  activity: Activity;
  /** Se llama con la actividad que contestó el backend, ya con su `is_enabled` nuevo. */
  onToggled: (activity: Activity) => void;
  onCancel: () => void;
}

export function ActivityStatusConfirmation({
  campaignId,
  activity,
  onToggled,
  onCancel,
}: ActivityStatusConfirmationProps) {
  const titleId = useId();
  const { isSubmitting, error, toggle } = useActivityStatusToggle(campaignId, activity, onToggled);
  const isDisabling = activity.is_enabled;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="panel max-h-[85vh] w-[min(92vw,460px)] overflow-y-auto px-[22px] py-5"
    >
      <h2 id={titleId} className="font-heading text-[22px] font-semibold uppercase leading-none">
        {isDisabling ? "Desactivar actividad" : "Activar actividad"}
      </h2>

      <div className="mt-4 flex flex-col gap-4">
        {/* Un 403, una caída de red o un 404 de la actividad que otra persona retiró mientras tanto:
            se muestra acá y el diálogo sigue abierto, así el cambio se puede reintentar o abandonar. */}
        {error !== null && <ErrorState message={error.message} />}

        <div className="flex flex-col gap-2 text-[13px] text-[var(--text)]">
          {isDisabling ? (
            <>
              <p>
                <strong>{activity.name}</strong> deja de ofrecerse al programar: no va a aparecer en
                la paleta de la grilla para las franjas que se armen de acá en adelante.
              </p>
              {/* Lo que el backend hace y lo que no: `_set_enabled` solo da vuelta la bandera. */}
              <p>
                Lo que ya está programado con ella <strong>no se borra</strong> y los agentes la
                conservan entre sus actividades habilitadas.
              </p>
              <p className="text-[var(--neutral-700)]">
                Sigue en el catálogo, con el filtro &quot;Inactivas&quot;, y se puede volver a
                activar cuando haga falta.
              </p>
            </>
          ) : (
            <>
              <p>
                <strong>{activity.name}</strong> vuelve a ofrecerse al programar, con el color y la
                cobertura que tiene configurados.
              </p>
              <p className="text-[var(--neutral-700)]">
                Las semanas que se armaron mientras estuvo inactiva no cambian.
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
