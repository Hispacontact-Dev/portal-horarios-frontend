"use client";

import { Button } from "@/components/ui/Button";

import type { ActivityFormConfirmation } from "../../hooks/useActivityForm";
import { ActivityUsageNotice } from "./ActivityUsageNotice";

/**
 * Lo que arrastra dar vuelta el interruptor de "Operativa" (T-029, punto 3 del desglose).
 *
 * **Advierte, no bloquea.** El cambio no borra ni mueve ninguna celda: las que ya están programadas
 * siguen donde están, pero pasan a contar —o a dejar de contar— en la cobertura de esas semanas, que
 * es un número que Planeación ya miró. Quien está en la pantalla es quien sabe si el interruptor
 * estaba mal cargado desde el principio; lo que no puede pasar es que se entere después.
 *
 * Lo que este paso no hace es recalcular nada: la cobertura se pide a `GET /cobertura` y se va a ver
 * sola la próxima vez que se abra. El aviso dice cuánto hay en juego y dónde mirar.
 */
interface ActivityCoverageConfirmationProps {
  confirmation: ActivityFormConfirmation;
  isSubmitting: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ActivityCoverageConfirmation({
  confirmation,
  isSubmitting,
  onConfirm,
  onCancel,
}: ActivityCoverageConfirmationProps) {
  const { usage, nextCountsForCoverage } = confirmation;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 text-[13px] text-[var(--text)]">
        <p>
          {nextCountsForCoverage
            ? "La actividad pasa a ser operativa: lo que ya está programado con ella empieza a sumar en la cobertura."
            : "La actividad deja de ser operativa: lo que ya está programado con ella deja de sumar en la cobertura."}
        </p>

        {/* El conteo de agentes habilitados no entra acá: lo que cambia es la cobertura de lo ya
            programado, y cuántos agentes *podrían* programarla no dice nada sobre eso. */}
        <ActivityUsageNotice isChecking={false} usage={usage} enabledAgents={null} />

        {/* Solo cuando hay celdas que nombrar: sin ninguna a la vista, "esas horas" no se refiere a
            nada de lo que el aviso mostró. */}
        {usage.cells > 0 && (
          <p className="text-[var(--neutral-700)]">
            Ninguna celda se borra ni se mueve. Lo que cambia es el conteo de esas horas en el
            resumen de cobertura.
          </p>
        )}
      </div>

      <div className="flex items-center justify-end gap-2.5 border-t border-[var(--divider)] pt-4">
        <Button type="button" variant="secondary" onClick={onCancel} disabled={isSubmitting}>
          Volver
        </Button>
        <Button type="button" onClick={onConfirm} disabled={isSubmitting}>
          {isSubmitting ? "Guardando…" : "Guardar de todas formas"}
        </Button>
      </div>
    </div>
  );
}
