"use client";

import type { ClassifiedError } from "@/lib/api/errors";
import { useAsyncAction } from "@/lib/hooks/useAsyncAction";

import { updateAgent } from "../api/agents";
import type { Agent, AgentStatus } from "../types/agent";

/**
 * Activar o inactivar un agente (T-017).
 *
 * No es un endpoint aparte: es el mismo `PUT /agentes/{id}` de la edición, con `status` como único
 * campo (Anexo A §4). Por eso tampoco pasa por `buildAgentUpdate`, que deja `status` afuera a
 * propósito: lo que se manda acá no es un formulario, es un campo.
 *
 * El manejo de la escritura lo trae `useAsyncAction` —doble click, clasificación del error y el 401
 * ya resueltos—; este hook solo decide a qué estado lleva el interruptor y le avisa a la vista con
 * el agente que contestó el backend, no con uno armado en cliente.
 *
 * ```tsx
 * const toggle = useAgentStatusToggle(agent, onToggled);
 * ```
 */
export interface AgentStatusToggleState {
  isSubmitting: boolean;
  /** Lo que contestó el backend si el cambio falló, para mostrarlo sin cerrar la confirmación. */
  error: ClassifiedError | null;
  toggle: () => void;
}

/** El estado al que lleva pulsar el interruptor: el contrario del que tiene. */
export function nextAgentStatus(agent: Agent): AgentStatus {
  return agent.status === "active" ? "inactive" : "active";
}

export function useAgentStatusToggle(
  agent: Agent,
  onToggled: (agent: Agent) => void,
): AgentStatusToggleState {
  const { state, submit } = useAsyncAction((status: AgentStatus) =>
    updateAgent(agent.id, { status }),
  );

  function toggle() {
    void submit(nextAgentStatus(agent)).then((updated) => {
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
