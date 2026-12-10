"use client";

import { useAsyncResource } from "@/lib/hooks/useAsyncResource";

import { listAgents } from "../api/agents";
import type { Agent, AgentStatus } from "../types/agent";

/**
 * El maestro de agentes de una campaña, para la lista y los selectores del módulo.
 *
 * Los dos filtros que el contrato de `GET /agentes` acepta viajan al backend; **la búsqueda y la
 * actividad habilitada no**, porque el endpoint no tiene esos parámetros (Anexo A §4) y las
 * resuelve en cliente quien pinta la lista, con `filterAgents`.
 *
 * ```tsx
 * const { state, retry } = useAgents({ campaignId, status: "active" });
 * ```
 */
export interface UseAgentsOptions {
  /** La campaña que se consulta, o `null` para no filtrar por campaña. */
  campaignId: string | null;
  /**
   * El estado que se pide, o `null` para traer activos e inactivos.
   *
   * Lo traduce quien lo llama: `useAgentsFilters` con `statusQuery`, y el selector múltiple con su
   * propio interruptor. Acá llega ya en los términos del contrato porque es lo que va a la red.
   */
  status: AgentStatus | null;
}

export function useAgents({ campaignId, status }: UseAgentsOptions) {
  return useAsyncResource<Agent[]>(
    (signal) => listAgents({ campaign_id: campaignId, status }, signal),
    [campaignId, status],
    // Sólo la campaña cuenta como filtro. El estado también recorta la consulta, pero su valor por
    // omisión —activos— no es una elección: contarlo haría que un maestro vacío se reportara como
    // "no hay agentes que cumplan con el filtro", que es la distinción que `hasFilters` existe
    // para hacer bien. Los dos filtros de cliente se cuentan en la vista, que es donde se aplican.
    { hasFilters: campaignId !== null },
  );
}
