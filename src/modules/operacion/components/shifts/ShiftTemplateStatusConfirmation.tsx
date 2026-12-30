"use client";

import { useId } from "react";

import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/ErrorState";

import { useShiftTemplateToggle } from "../../hooks/useShiftTemplateToggle";
import type { ShiftTemplate } from "../../types/shift";

/**
 * Lo que cambia al sacar una plantilla de turno de circulación, o al volver a ofrecerla (T-031).
 *
 * **La confirmación existe porque la acción no se ve donde se pulsa**: lo que cambia es qué turnos
 * se ofrecen al asignar, y eso pasa en otra pantalla. Y el alcance es ancho: la plantilla es global,
 * así que una baja acá la retira para todas las campañas. Confirman los dos sentidos, porque
 * reponerla también cambia lo que Planeación va a encontrar al asignar.
 *
 * Lo que **no** cambia es lo ya programado: el turno asignado se guarda por agente-día con sus
 * propias horas, no como una referencia a la plantilla (brief §6), así que deshabilitarla no
 * reescribe ninguna semana. Es justamente lo que permite modificar un turno sin reconstruir la
 * programación, y lo que el diálogo tiene que dejar claro antes de que alguien dude en apretar.
 *
 * El hook de la escritura vive acá adentro a propósito: el `Modal` no renderiza nada cerrado, así
 * que cerrar y volver a abrir deja el error de un intento anterior atrás, sin tener que limpiarlo.
 */
interface ShiftTemplateStatusConfirmationProps {
  template: ShiftTemplate;
  /** Se llama con la plantilla que contestó el backend, ya con su `is_enabled` nuevo. */
  onToggled: (template: ShiftTemplate) => void;
  onCancel: () => void;
}

export function ShiftTemplateStatusConfirmation({
  template,
  onToggled,
  onCancel,
}: ShiftTemplateStatusConfirmationProps) {
  const titleId = useId();
  const { isSubmitting, error, toggle } = useShiftTemplateToggle(template, onToggled);
  const isDisabling = template.is_enabled;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="panel max-h-[85vh] w-[min(92vw,460px)] overflow-y-auto bg-[var(--bg)] px-[22px] py-5"
    >
      <h2 id={titleId} className="font-heading text-[22px] font-semibold uppercase leading-none">
        {isDisabling ? "Desactivar turno" : "Activar turno"}
      </h2>

      <div className="mt-4 flex flex-col gap-4">
        {/* Un 403, una caída de red o un 404 de la plantilla que otra persona retiró mientras tanto:
            se muestra acá y el diálogo sigue abierto, así el cambio se puede reintentar o
            abandonar. */}
        {error !== null && <ErrorState message={error.message} />}

        <div className="flex flex-col gap-2 text-[13px] text-[var(--text)]">
          {isDisabling ? (
            <>
              <p>
                <strong>{template.name}</strong> ({template.start} a {template.end}) deja de
                ofrecerse al asignar turnos, <strong>en todas las campañas</strong>: la biblioteca de
                turnos es del módulo entero, no de una campaña.
              </p>
              {/* Dónde se está usando, que es lo que el desglose de T-034 pide ver antes de
                  retirarlo. El número sale de `agents_using`, que el backend cuenta sobre las
                  asignaciones; el copy dice "de hoy en adelante" porque es la ventana que ese conteo
                  mira, no una aproximación. */}
              <p>
                {template.agents_using === 0
                  ? "Ningún agente lo tiene asignado de hoy en adelante."
                  : template.agents_using === 1
                    ? "1 agente lo tiene asignado de hoy en adelante."
                    : `${template.agents_using} agentes lo tienen asignado de hoy en adelante.`}
              </p>

              {/* Lo que el backend hace y lo que no: `_set_enabled` solo da vuelta la bandera. */}
              <p>
                Los turnos <strong>ya asignados siguen en pie</strong> —también los de antes de hoy,
                que no entran en esa cuenta—: se guardaron por agente y día con sus propias horas, así
                que ninguna semana programada cambia.
              </p>
              <p className="text-[var(--neutral-700)]">
                Sigue en la biblioteca y se puede volver a activar cuando haga falta.
              </p>
            </>
          ) : (
            <>
              <p>
                <strong>{template.name}</strong> ({template.start} a {template.end}) vuelve a
                ofrecerse al asignar turnos en todas las campañas, con la jornada y los días que ya
                tiene.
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
