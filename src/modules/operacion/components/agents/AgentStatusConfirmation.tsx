"use client";

import { useId } from "react";

import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/ErrorState";

import { useAgentStatusToggle } from "../../hooks/useAgentStatusToggle";
import type { Agent } from "../../types/agent";

/**
 * Lo que cambia al activar o inactivar un agente, antes de hacerlo (T-017, primer punto del
 * desglose).
 *
 * **La confirmación existe porque la acción no es sobre el maestro, es sobre la programación**: un
 * agente inactivo deja de aparecer al armar semanas nuevas, y eso no se ve en la pantalla donde se
 * pulsa el interruptor. Por eso confirman los dos sentidos y no solo inactivar: reactivar vuelve a
 * meter a alguien en la programación, que es igual de consecuente.
 *
 * **Sin campo de motivo.** El desglose lo pide, pero `AgentUpdate` no tiene dónde ponerlo —ni acá ni
 * en el backend—, y capturar un texto que no viaja prometería una trazabilidad que no existe. El
 * motivo del cambio es T-090, que es la tarea que introduce esa captura.
 *
 * El hook de la escritura vive acá adentro a propósito: el `Modal` no renderiza nada cerrado, así
 * que cerrar y volver a abrir deja el error de un intento anterior atrás, sin tener que limpiarlo.
 */
interface AgentStatusConfirmationProps {
  agent: Agent;
  /** Se llama con el agente que contestó el backend, ya con su estado nuevo. */
  onToggled: (agent: Agent) => void;
  onCancel: () => void;
}

export function AgentStatusConfirmation({
  agent,
  onToggled,
  onCancel,
}: AgentStatusConfirmationProps) {
  const titleId = useId();
  const { isSubmitting, error, toggle } = useAgentStatusToggle(agent, onToggled);
  const isDeactivating = agent.status === "active";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="panel max-h-[85vh] w-[min(92vw,460px)] overflow-y-auto bg-[var(--bg)] px-[22px] py-5"
    >
      <h2 id={titleId} className="font-heading text-[22px] font-semibold uppercase leading-none">
        {isDeactivating ? "Inactivar agente" : "Activar agente"}
      </h2>

      <div className="mt-4 flex flex-col gap-4">
        {/* Un 403, una caída de red o un 404 del agente que otra persona borró mientras tanto: se
            muestra acá y el diálogo sigue abierto, así el cambio se puede reintentar o abandonar. */}
        {error !== null && <ErrorState message={error.message} />}

        <div className="flex flex-col gap-2 text-[13px] text-[var(--text)]">
          {isDeactivating ? (
            <>
              <p>
                <strong>{agent.full_name}</strong> deja de aparecer al programar semanas nuevas y en
                los selectores de agentes del módulo.
              </p>
              {/* El dato se conserva: es lo que el desglose pide ("conservados en históricos") y lo
                  que hace el backend, que no borra nada al cambiar el estado. */}
              <p>
                Lo que ya tenga programado <strong>no se borra</strong>: las semanas en construcción
                y las publicadas quedan como están.
              </p>
              <p className="text-[var(--neutral-700)]">
                Sigue en el maestro y se puede volver a activar cuando haga falta.
              </p>
            </>
          ) : (
            <>
              <p>
                <strong>{agent.full_name}</strong> vuelve a aparecer al programar semanas nuevas y en
                los selectores de agentes.
              </p>
              <p className="text-[var(--neutral-700)]">
                Las semanas que se armaron mientras estuvo inactivo no lo incluyen: hay que
                programarlo en cada una.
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
              ? isDeactivating
                ? "Inactivando…"
                : "Activando…"
              : isDeactivating
                ? "Inactivar"
                : "Activar"}
          </Button>
        </div>
      </div>
    </div>
  );
}
