"use client";

import { useState } from "react";

import { useAsyncAction } from "@/lib/hooks/useAsyncAction";
import type { ClassifiedError } from "@/lib/api/errors";

import { createAgent } from "../api/agents";
import type { Agent } from "../types/agent";
import {
  agentFormFieldForServerMessage,
  buildAgentCreate,
  EMPTY_AGENT_FORM_VALUES,
  validateAgentForm,
  type AgentFormErrors,
  type AgentFormField,
  type AgentFormValues,
} from "../utils/agentForm";

/**
 * El alta de un agente: lo que se tipeó, lo que falta y el envío a `POST /agentes` (T-015).
 *
 * Las reglas no viven acá —son de `utils/agentForm.ts`, que se prueba con valores— y el manejo de
 * la escritura tampoco: lo trae `useAsyncAction`, que ya resuelve el doble click, la clasificación
 * del error y el 401. Este hook es el pegamento: junta los dos y decide **de qué campo cuelga cada
 * error**.
 *
 * ```tsx
 * const form = useAgentForm({ campaignId: campaign.id, onCreated: close });
 * ```
 */
export interface UseAgentFormOptions {
  /** La campaña en la que se está dando de alta. Entra fija: la elige la pantalla, no el formulario. */
  campaignId: string;
  /** Se llama con el agente creado, después de que el backend confirmó. */
  onCreated: (agent: Agent) => void;
}

export interface AgentFormState {
  values: AgentFormValues;
  /** Un mensaje por campo: lo que falta en el cliente, o lo que el servidor devolvió para ese campo. */
  errors: AgentFormErrors;
  /** El error del servidor que no corresponde a ningún campo (permiso, red, contrato). */
  formError: ClassifiedError | null;
  isSubmitting: boolean;
  setField: <K extends AgentFormField>(field: K, value: AgentFormValues[K]) => void;
  toggleActivity: (activityId: string) => void;
  submit: () => void;
}

export function useAgentForm({ campaignId, onCreated }: UseAgentFormOptions): AgentFormState {
  const [values, setValues] = useState<AgentFormValues>({
    ...EMPTY_AGENT_FORM_VALUES,
    campaign_id: campaignId,
  });
  const [clientErrors, setClientErrors] = useState<AgentFormErrors>({});

  const { state, submit: send } = useAsyncAction(createAgent);

  const serverError = state.status === "error" ? state.error : null;
  // De qué campo cuelga lo que contestó el backend. `null` es un error que no es de ningún campo
  // —403, caída de red, respuesta fuera de contrato— y se muestra arriba del formulario.
  const serverField = serverError === null ? null : agentFormFieldForServerMessage(serverError.message);

  // Los del cliente pisan a los del servidor: si alguien borró el nombre después del 409, lo que hay
  // que decirle es que el nombre falta, no que estaba repetido.
  const errors: AgentFormErrors =
    serverField === null ? clientErrors : { [serverField]: serverError?.message, ...clientErrors };

  function setField<K extends AgentFormField>(field: K, value: AgentFormValues[K]) {
    setValues((prev) => ({ ...prev, [field]: value }));
    // El mensaje de ese campo se va al tocarlo: dejarlo mientras se corrige convierte la ayuda en
    // ruido. El resto de los campos conserva el suyo.
    setClientErrors((prev) => {
      if (prev[field] === undefined) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  function toggleActivity(activityId: string) {
    const selected = new Set(values.allowed_activity_ids);
    if (selected.has(activityId)) {
      selected.delete(activityId);
    } else {
      selected.add(activityId);
    }
    setField("allowed_activity_ids", [...selected]);
  }

  function submit() {
    const found = validateAgentForm(values);
    setClientErrors(found);
    // Nada sale a la red si falta algo: el 422 que volvería no diría más de lo que ya se sabe acá.
    if (Object.keys(found).length > 0) return;

    void send(buildAgentCreate(values)).then((agent) => {
      // `undefined` es el envío que falló o se canceló: el error ya quedó en el estado de
      // `useAsyncAction` y los valores se conservan para corregir sin volver a tipear todo.
      if (agent !== undefined) onCreated(agent);
    });
  }

  return {
    values,
    errors,
    formError: serverField === null ? serverError : null,
    isSubmitting: state.status === "submitting",
    setField,
    toggleActivity,
    submit,
  };
}
