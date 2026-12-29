"use client";

import { useMemo } from "react";

import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";

import { ActivitiesFilters } from "../components/activities/ActivitiesFilters";
import { ActivitiesTable } from "../components/activities/ActivitiesTable";
import { OpsPageHeader } from "../components/layout/OpsPageHeader";
import { OpsSkeleton } from "../components/shared/OpsSkeleton";
import { useActivitiesFilters, type ActivitiesFiltersState } from "../hooks/useActivitiesFilters";
import { useAgents } from "../hooks/useAgents";
import { useCampaignActivities } from "../hooks/useCampaignActivities";
import { useOpsCampaign } from "../store/OpsCampaignProvider";
import type { Agent } from "../types/agent";
import type { Campaign } from "../types/campaign";
import {
  countAgentsByActivity,
  filterActivities,
  sortActivitiesByName,
  type ActivityStatusFilter,
} from "../utils/activitiesFilters";
import { opsSectionByKey } from "../utils/sections";

/**
 * El catálogo de actividades de la campaña activa: consultar, buscar y filtrar por estado (T-023).
 *
 * Es de lectura. El alta y la edición son T-024, el selector de color T-025 y el orden configurable
 * T-026 —que es también quien tiene que traer el campo de orden, porque hoy ni el contrato ni el
 * backend lo tienen, así que esta tabla sale alfabética y sin columna de orden.
 *
 * El reparto del trabajo no es una preferencia: `GET /campanas/{id}/actividades` devuelve el
 * catálogo entero de la campaña, deshabilitadas incluidas y sin parámetros, así que el estado y la
 * búsqueda se resuelven sobre esa respuesta con `filterActivities`.
 */

// Identidad estable para el maestro sin datos: un `[]` nuevo por render invalidaría el `useMemo` del
// conteo en cada pasada. Mismo recurso que `AgentesView`.
const NO_AGENTS: readonly Agent[] = [];

// El adjetivo en singular, que es como entra en el copy del vacío. Las etiquetas del control están
// en plural —"Activas", porque rotulan una lista— y pegarlas acá daría "ninguna actividad activas".
const STATUS_ADJECTIVE: Record<ActivityStatusFilter, string> = {
  enabled: "actividad activa",
  disabled: "actividad inactiva",
  all: "actividad",
};

/**
 * El copy del vacío cuando el catálogo tiene actividades pero los filtros no dejaron ninguna.
 *
 * Es un vacío distinto del de la campaña sin actividades, y el único que se arregla con el botón de
 * limpiar: por eso lo nombra con el filtro que viajó.
 */
function buildFilteredEmptyMessage(filters: ActivitiesFiltersState["filters"]): string {
  const subject = STATUS_ADJECTIVE[filters.status];
  if (filters.query === "") return `Ninguna ${subject} en esta campaña.`;
  return `Ninguna ${subject} coincide con "${filters.query}".`;
}

interface ActivitiesPanelProps {
  campaign: Campaign;
  filters: ActivitiesFiltersState;
}

/**
 * Los filtros y la tabla de una campaña ya resuelta.
 *
 * Va aparte de la vista porque las dos lecturas se piden por campaña: el catálogo y —para el
 * indicador de cuántos agentes tienen habilitada cada actividad— el maestro de la misma campaña.
 * Así los hooks reciben un id y no un `string | null` que habría que custodiar en cada render.
 */
function ActivitiesPanel({ campaign, filters }: ActivitiesPanelProps) {
  const { activities, isLoading, error, reload } = useCampaignActivities(campaign.id);

  // El conteo no está en el contrato: sale de cruzar el maestro de la campaña con
  // `allowed_activity_ids`. Se piden los **activos**, que son con los que se programa y el mismo
  // número que el maestro muestra con su filtro por omisión.
  const { state: agentsState } = useAgents({ campaignId: campaign.id, status: "active" });
  const agents: readonly Agent[] =
    agentsState.status === "success" || agentsState.status === "empty"
      ? agentsState.data
      : NO_AGENTS;

  const agentCounts = useMemo(() => countAgentsByActivity(agents), [agents]);

  // Primero el filtro y después el orden: ordenar copia el arreglo, así que hacerlo sobre lo ya
  // recortado es menos trabajo y da el mismo resultado.
  const rows = useMemo(
    () => sortActivitiesByName(filterActivities(activities, filters.clientFilters)),
    [activities, filters.clientFilters],
  );

  // El catálogo llegó y la campaña no tiene ninguna configurada. No es lo mismo que el vacío por
  // filtros, y no se arregla limpiándolos.
  const emptyCatalog = !isLoading && error === null && activities.length === 0;

  return (
    <>
      <section className="panel anim-up px-[22px] py-5" style={{ animationDelay: ".1s" }}>
        <ActivitiesFilters
          status={filters.filters.status}
          onStatusChange={filters.setStatus}
          draftQuery={filters.draftQuery}
          onDraftQueryChange={filters.setDraftQuery}
          hasFilters={filters.hasFilters}
          onClear={filters.clear}
        />
      </section>

      <section className="panel anim-up px-[22px] py-5" style={{ animationDelay: ".15s" }}>
        <header className="mb-3">
          <h2 className="font-heading text-[15px] font-semibold uppercase tracking-[.04em]">
            Actividades de {campaign.name}
          </h2>
          <p className="text-[12px] text-[var(--neutral-700)]">
            Las actividades se configuran por campaña. La muestra de color es la que después se ve en
            la grilla de programación.
          </p>
        </header>

        {isLoading && <OpsSkeleton rows={6} label="Cargando actividades…" />}

        {error !== null && <ErrorState message={error.message} onRetry={reload} />}

        {emptyCatalog && (
          <EmptyState message="Esta campaña todavía no tiene actividades configuradas." />
        )}

        {!isLoading && error === null && activities.length > 0 && (
          <>
            {rows.length === 0 ? (
              <EmptyState message={buildFilteredEmptyMessage(filters.filters)} />
            ) : (
              <ActivitiesTable
                rows={rows}
                agentCounts={agentCounts}
                countsLoading={agentsState.status === "loading"}
                countsFailed={agentsState.status === "error"}
              />
            )}
          </>
        )}
      </section>
    </>
  );
}

export function ActividadesView() {
  const section = opsSectionByKey("actividades");
  const { state: campaignsState, campaign } = useOpsCampaign();
  const filters = useActivitiesFilters();

  return (
    <div className="flex flex-col gap-[22px]">
      <OpsPageHeader section={section} />

      {/* Sin campaña activa no hay catálogo que consultar. El error de la lectura de campañas no se
          repite acá: lo muestra el selector de la cabecera, con su reintento, que es de quien es esa
          lectura (mismo criterio que el maestro de agentes). */}
      {campaign === null ? (
        (campaignsState.status === "loading" || campaignsState.status === "empty") && (
          <section className="panel anim-up px-[22px] py-5" style={{ animationDelay: ".1s" }}>
            {campaignsState.status === "loading" ? (
              <OpsSkeleton rows={1} label="Cargando campañas…" />
            ) : (
              <EmptyState message="Todavía no hay campañas habilitadas. Las actividades se configuran por campaña." />
            )}
          </section>
        )
      ) : (
        <ActivitiesPanel campaign={campaign} filters={filters} />
      )}
    </div>
  );
}
