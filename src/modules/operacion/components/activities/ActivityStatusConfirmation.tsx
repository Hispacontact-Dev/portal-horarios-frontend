"use client";

import { useEffect, useId } from "react";

import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/ErrorState";

import { useActivityStatusToggle } from "../../hooks/useActivityStatusToggle";
import { useActivityUsage } from "../../hooks/useActivityUsage";
import type { Activity } from "../../types/activity";
import { ActivityUsageNotice } from "./ActivityUsageNotice";

/**
 * Lo que cambia al retirar una actividad del catálogo, o al volver a ofrecerla (T-024), con lo que
 * esa actividad ya tiene programado (T-029, punto 2 del desglose).
 *
 * **La confirmación existe porque la acción no se ve donde se pulsa**: lo que cambia está en la
 * grilla de programación y en la paleta, no en esta tabla. Confirman los dos sentidos, porque
 * volver a ofrecer una actividad también cambia lo que Planeación va a encontrar al programar.
 *
 * **Desactivar no se bloquea nunca.** El primer punto de T-029 es justamente que una actividad en
 * uso se inactive en vez de eliminarse: inactivar *es* la salida sin pérdida, así que negarla no
 * tendría a dónde mandar a nadie. Lo que sí hace falta es que el número esté a la vista antes, y por
 * eso el botón espera a que la revisión termine.
 *
 * El hook de la escritura vive acá adentro a propósito: el `Modal` no renderiza nada cerrado, así
 * que cerrar y volver a abrir deja el error de un intento anterior atrás, sin tener que limpiarlo.
 * La revisión de la programación aprovecha lo mismo: se dispara al montar y no hay nada que limpiar
 * al cerrar.
 */
interface ActivityStatusConfirmationProps {
  campaignId: string;
  activity: Activity;
  /**
   * Cuántos agentes activos la tienen habilitada, o `null` si no se pudo afirmar.
   *
   * Llega derivado de la vista y no se pide acá: es el mismo cruce del maestro con
   * `allowed_activity_ids` que ya alimenta la columna de la tabla, y pedirlo de nuevo sería una
   * segunda lectura de lo mismo cada vez que se abre el diálogo.
   */
  enabledAgents: number | null;
  /** Se llama con la actividad que contestó el backend, ya con su `is_enabled` nuevo. */
  onToggled: (activity: Activity) => void;
  onCancel: () => void;
}

export function ActivityStatusConfirmation({
  campaignId,
  activity,
  enabledAgents,
  onToggled,
  onCancel,
}: ActivityStatusConfirmationProps) {
  const titleId = useId();
  const { isSubmitting, error, toggle } = useActivityStatusToggle(campaignId, activity, onToggled);
  const isDisabling = activity.is_enabled;

  // Solo al retirarla del catálogo: volver a ofrecerla no deja ninguna celda apuntando a algo que
  // dejó de estar, así que no hay nada que contar antes de confirmar.
  const { isChecking, usage, check } = useActivityUsage(campaignId);
  useEffect(() => {
    if (isDisabling) void check(activity.id);
    // Una vez, al abrir: el diálogo se monta por actividad y `check` cancela lo anterior si cambia.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activity.id, isDisabling]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="panel max-h-[85vh] w-[min(92vw,460px)] overflow-y-auto bg-[var(--bg)] px-[22px] py-5"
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

              {/* Cuánto hay en juego, que es lo que el aviso de T-029 viene a poner a la vista. */}
              <div className="border-t border-[var(--divider)] pt-3">
                <ActivityUsageNotice
                  isChecking={isChecking}
                  usage={usage}
                  enabledAgents={enabledAgents}
                />
              </div>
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
          {/* Espera la revisión: desactivar sin haber visto el número sería el aviso que T-029 pide,
              puesto donde no llega a leerse. No la bloquea, la demora. */}
          <Button type="button" onClick={toggle} disabled={isSubmitting || isChecking}>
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
