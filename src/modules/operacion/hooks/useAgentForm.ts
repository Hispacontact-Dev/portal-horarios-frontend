"use client";

import { useState } from "react";

import { useAsyncAction } from "@/lib/hooks/useAsyncAction";
import type { ClassifiedError } from "@/lib/api/errors";

import { createAgent, updateAgent } from "../api/agents";
import type { Agent, AgentCreate, AgentUpdate } from "../types/agent";
import {
  agentFormFieldForServerMessage,
  buildAgentCreate,
  buildAgentUpdate,
  EMPTY_AGENT_FORM_VALUES,
  hasAgentChanges,
  removedActivityIds,
  validateAgentForm,
  valuesFromAgent,
  type AgentFormErrors,
  type AgentFormField,
  type AgentFormValues,
} from "../utils/agentForm";
import { useAgentActivityImpact, type AgentActivityImpact } from "./useAgentActivityImpact";

/**
 * El alta (T-015) y la edición (T-016) de un agente: lo que se tipeó, lo que falta, lo que hay que
 * confirmar antes de guardar, y el envío.
 *
 * Las reglas no viven acá —son de `utils/agentForm.ts`, que se prueba con valores— y el manejo de
 * la escritura tampoco: lo trae `useAsyncAction`, que ya resuelve el doble click, la clasificación
 * del error y el 401. Este hook es el pegamento: junta los dos, decide **de qué campo cuelga cada
 * error** y, al editar, **qué hay que advertir antes de mandar el `PUT`**.
 *
 * ```tsx
 * const form = useAgentForm({ campaignId: campaign.id, agent, onSaved: close });
 * ```
 */
export interface UseAgentFormOptions {
  /**
   * La campaña donde se da de alta. En edición es la del agente, y sirve de respaldo: la que manda
   * es `agent.campaign_id`.
   */
  campaignId: string;
  /** El agente que se edita, o `undefined` para dar de alta. */
  agent?: Agent;
  /** Se llama con el agente creado o actualizado, después de que el backend confirmó. */
  onSaved: (agent: Agent) => void;
}

/** Lo que hay que advertir antes de guardar una edición. */
export interface AgentFormConfirmation {
  /** Las actividades que la edición le quita al agente. */
  removedActivityIds: string[];
  /** Dónde ya están programadas esas actividades, en semanas en construcción. */
  impact: AgentActivityImpact;
  /** La edición mueve al agente de campaña, lo que arrastra efectos propios. */
  campaignChanged: boolean;
}

export interface AgentFormState {
  mode: "create" | "edit";
  values: AgentFormValues;
  /** Un mensaje por campo: lo que falta en el cliente, o lo que el servidor devolvió para ese campo. */
  errors: AgentFormErrors;
  /** El error del servidor que no corresponde a ningún campo (permiso, red, contrato). */
  formError: ClassifiedError | null;
  isSubmitting: boolean;
  /** Se está averiguando el impacto de lo que se quita; el guardado espera esa respuesta. */
  isCheckingImpact: boolean;
  /** Lo que hay que confirmar, o `null` si no hay nada pendiente. */
  confirmation: AgentFormConfirmation | null;
  /** En edición, si hay algo distinto que guardar. En alta, siempre `true`. */
  hasChanges: boolean;
  setField: <K extends AgentFormField>(field: K, value: AgentFormValues[K]) => void;
  /** Cambia de campaña y vacía las actividades, que son de la campaña anterior. */
  setCampaign: (campaignId: string) => void;
  toggleActivity: (activityId: string) => void;
  /** Valida y guarda, o pide confirmación si la edición arrastra efectos. */
  submit: () => void;
  /** Guarda lo que la confirmación estaba mostrando. */
  confirm: () => void;
  /** Vuelve al formulario sin guardar. */
  cancelConfirmation: () => void;
}

/** Lo que viaja al backend, en la forma que lo distingue el envío. */
type AgentSubmitInput =
  | { kind: "create"; body: AgentCreate }
  | { kind: "edit"; agentId: string; body: AgentUpdate };

function submitAgent(input: AgentSubmitInput): Promise<Agent> {
  return input.kind === "create"
    ? createAgent(input.body)
    : updateAgent(input.agentId, input.body);
}

export function useAgentForm({ campaignId, agent, onSaved }: UseAgentFormOptions): AgentFormState {
  const mode = agent === undefined ? "create" : "edit";

  const [values, setValues] = useState<AgentFormValues>(() =>
    agent === undefined
      ? { ...EMPTY_AGENT_FORM_VALUES, campaign_id: campaignId }
      : valuesFromAgent(agent),
  );
  const [clientErrors, setClientErrors] = useState<AgentFormErrors>({});
  const [confirmation, setConfirmation] = useState<AgentFormConfirmation | null>(null);

  const { state, submit: send } = useAsyncAction(submitAgent);
  // La campaña **original** es la que hay que consultar: lo ya programado vive ahí, no en la
  // campaña a la que se estaría moviendo al agente.
  const impact = useAgentActivityImpact(agent?.campaign_id ?? campaignId, agent?.id ?? "");

  const serverError = state.status === "error" ? state.error : null;
  // De qué campo cuelga lo que contestó el backend. `null` es un error que no es de ningún campo
  // —403, caída de red, respuesta fuera de contrato— y se muestra arriba del formulario.
  const serverField = serverError === null ? null : agentFormFieldForServerMessage(serverError.message);

  // Los del cliente pisan a los del servidor: si alguien borró el nombre después del 409, lo que hay
  // que decirle es que el nombre falta, no que estaba repetido.
  const errors: AgentFormErrors =
    serverField === null ? clientErrors : { [serverField]: serverError?.message, ...clientErrors };

  function clearFieldError(field: AgentFormField) {
    setClientErrors((prev) => {
      if (prev[field] === undefined) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  function setField<K extends AgentFormField>(field: K, value: AgentFormValues[K]) {
    setValues((prev) => ({ ...prev, [field]: value }));
    // El mensaje de ese campo se va al tocarlo: dejarlo mientras se corrige convierte la ayuda en
    // ruido. El resto de los campos conserva el suyo.
    clearFieldError(field);
    // Lo que se había revisado dejó de ser lo que se va a guardar.
    impact.reset();
  }

  function setCampaign(nextCampaignId: string) {
    // Las actividades habilitadas son de una campaña: conservarlas al mudar al agente daría un 422
    // del backend, que valida que pertenezcan a la campaña del agente. Se vacían y se vuelven a
    // elegir del catálogo nuevo, que es lo que la confirmación avisa.
    setValues((prev) => ({ ...prev, campaign_id: nextCampaignId, allowed_activity_ids: [] }));
    clearFieldError("campaign_id");
    clearFieldError("allowed_activity_ids");
    impact.reset();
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

  function sendValues() {
    const input: AgentSubmitInput =
      agent === undefined
        ? { kind: "create", body: buildAgentCreate(values) }
        : { kind: "edit", agentId: agent.id, body: buildAgentUpdate(values, agent) };

    void send(input).then((saved) => {
      // `undefined` es el envío que falló o se canceló: el error ya quedó en el estado de
      // `useAsyncAction` y los valores se conservan para corregir sin volver a tipear todo.
      if (saved !== undefined) {
        setConfirmation(null);
        onSaved(saved);
      }
    });
  }

  function submit() {
    const found = validateAgentForm(values);
    setClientErrors(found);
    // Nada sale a la red si falta algo: el 422 que volvería no diría más de lo que ya se sabe acá.
    if (Object.keys(found).length > 0) return;

    if (agent === undefined) {
      sendValues();
      return;
    }

    // Editar sin cambios sería un `PUT` y una entrada de auditoría que no dicen nada.
    if (!hasAgentChanges(values, agent)) return;

    const removed = removedActivityIds(values, agent);
    const campaignChanged = values.campaign_id !== agent.campaign_id;

    // Una edición que no quita actividades ni mueve de campaña no rompe nada de lo programado: se
    // guarda directo, sin un paso de confirmación que no tendría nada que advertir.
    if (removed.length === 0 && !campaignChanged) {
      sendValues();
      return;
    }

    void impact.check(removed).then((found) => {
      setConfirmation({ removedActivityIds: removed, impact: found, campaignChanged });
    });
  }

  return {
    mode,
    values,
    errors,
    formError: serverField === null ? serverError : null,
    isSubmitting: state.status === "submitting",
    isCheckingImpact: impact.isChecking,
    confirmation,
    hasChanges: agent === undefined || hasAgentChanges(values, agent),
    setField,
    setCampaign,
    toggleActivity,
    submit,
    confirm: sendValues,
    cancelConfirmation: () => setConfirmation(null),
  };
}
