"use client";

import { useAsyncResource } from "@/lib/hooks/useAsyncResource";

import { listAgents } from "../api/agents";
import type { Agent } from "../types/agent";

/**
 * El maestro de agentes de una campaña, para los selectores del módulo.
 *
 * Los dos filtros que el contrato de `GET /agentes` acepta viajan al backend; **la búsqueda no**,
 * porque el endpoint no tiene parámetro de texto (Anexo A §4) y la resuelve en cliente quien pinta
 * la lista.
 *
 * `includeInactive` nace apagado: el maestro conserva a los agentes inactivos y programarle un
 * turno a alguien que ya no trabaja es el error que el filtro por omisión evita. Está en camelCase
 * —y no como el `status` del contrato— porque es la pregunta que hace la pantalla; traducirla al
 * `AgentFilters` que el backend espera es trabajo de este hook.
 *
 * ```tsx
 * const { state, retry } = useAgents({ campaignId, includeInactive: false });
 * ```
 */
export interface UseAgentsOptions {
  /** La campaña que se consulta, o `null` para no filtrar por campaña. */
  campaignId: string | null;
  /** Si la lista incluye además a los agentes inactivos. */
  includeInactive: boolean;
}

export function useAgents({ campaignId, includeInactive }: UseAgentsOptions) {
  return useAsyncResource<Agent[]>(
    (signal) =>
      listAgents({ campaign_id: campaignId, status: includeInactive ? null : "active" }, signal),
    [campaignId, includeInactive],
    // Sólo la campaña cuenta como filtro. `includeInactive` también recorta la consulta, pero es
    // el valor por omisión y no una elección: contarlo haría que un maestro vacío se reportara
    // como "no hay agentes que cumplan con el filtro", que es la distinción que `hasFilters`
    // existe para hacer bien.
    { hasFilters: campaignId !== null },
  );
}
