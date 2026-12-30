"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { classifyError, type ClassifiedError } from "@/lib/api/errors";

import { updateAgent } from "../api/agents";
import type { Agent } from "../types/agent";

/**
 * Habilitar y quitar actividades desde la lista de agentes, sin abrir el formulario.
 *
 * El contrato guarda la lista completa de actividades del agente, no de a una. Por eso **las escrituras
 * de un mismo agente van en fila** y cada una manda lo último elegido: dos clics seguidos en paralelo
 * se pisarían, y ganaría el que llegue después.
 *
 * Lo elegido se ve en el acto. Si una escritura falla, ese agente vuelve a lo que tenía.
 */
export interface AgentActivitiesState {
  /** Las actividades del agente, con lo que se está guardando puesto encima. */
  idsOf: (agent: Agent) => readonly string[];
  isSaving: boolean;
  error: ClassifiedError | null;
  setAllowed: (agents: readonly Agent[], activityId: string, isAllowed: boolean) => void;
}

interface UseAgentActivitiesOptions {
  agents: readonly Agent[];
  /**
   * Las actividades en circulación. Se manda solo lo que está acá: con una retirada en la lista, el
   * backend rechaza el guardado entero (422).
   */
  enabledIds: ReadonlySet<string>;
  /** Se llama cuando no queda nada en viaje, para volver a leer la lista. */
  onSettled: () => void;
}

// Habilitar una actividad a toda la campaña es una escritura por agente: de a cuatro para no saturar.
const CONCURRENCY = 4;

export function useAgentActivities({
  agents,
  enabledIds,
  onSettled,
}: UseAgentActivitiesOptions): AgentActivitiesState {
  const [overrides, setOverrides] = useState<ReadonlyMap<string, readonly string[]>>(new Map());
  const [isSaving, setSaving] = useState(false);
  const [error, setError] = useState<ClassifiedError | null>(null);
  // Lo elegido, al día en el momento y no al próximo render.
  const chosenRef = useRef(new Map<string, readonly string[]>());
  // Los agentes con algo por mandar, y los que tienen una escritura en viaje.
  const queueRef = useRef(new Set<string>());
  const busyRef = useRef(new Set<string>());
  const mountedRef = useRef(true);
  const settledRef = useRef(onSettled);
  settledRef.current = onSettled;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const publish = useCallback(() => {
    if (mountedRef.current) setOverrides(new Map(chosenRef.current));
  }, []);

  // La lista nueva ya trae lo guardado: seguir tapándola con lo elegido escondería un cambio ajeno.
  useEffect(() => {
    if (queueRef.current.size > 0 || busyRef.current.size > 0) return;
    chosenRef.current.clear();
    publish();
  }, [agents, publish]);

  const pump = useCallback(() => {
    for (const agentId of queueRef.current) {
      if (busyRef.current.size >= CONCURRENCY) return;
      if (busyRef.current.has(agentId)) continue;
      const ids = chosenRef.current.get(agentId);
      queueRef.current.delete(agentId);
      if (ids === undefined) continue;

      busyRef.current.add(agentId);
      updateAgent(agentId, { allowed_activity_ids: [...ids] })
        .catch((err: unknown) => {
          chosenRef.current.delete(agentId);
          queueRef.current.delete(agentId);
          if (mountedRef.current) setError(classifyError(err));
          publish();
        })
        .finally(() => {
          busyRef.current.delete(agentId);
          pump();
          if (busyRef.current.size > 0 || queueRef.current.size > 0 || !mountedRef.current) return;
          setSaving(false);
          settledRef.current();
        });
    }
  }, [publish]);

  const idsOf = useCallback(
    (agent: Agent) => overrides.get(agent.id) ?? agent.allowed_activity_ids,
    [overrides],
  );

  const setAllowed = useCallback(
    (targets: readonly Agent[], activityId: string, isAllowed: boolean) => {
      let changed = false;
      for (const agent of targets) {
        const current = chosenRef.current.get(agent.id) ?? agent.allowed_activity_ids;
        if (current.includes(activityId) === isAllowed) continue;
        const usable = current.filter((id) => enabledIds.has(id) && id !== activityId);
        chosenRef.current.set(agent.id, isAllowed ? [...usable, activityId] : usable);
        queueRef.current.add(agent.id);
        changed = true;
      }
      if (!changed) return;
      setError(null);
      setSaving(true);
      publish();
      pump();
    },
    [enabledIds, publish, pump],
  );

  return { idsOf, isSaving, error, setAllowed };
}
