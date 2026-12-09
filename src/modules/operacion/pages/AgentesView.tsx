"use client";

import { useState } from "react";

import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";

import { AgentsPagination } from "../components/agents/AgentsPagination";
import { AgentsTable } from "../components/agents/AgentsTable";
import { OpsPageHeader } from "../components/layout/OpsPageHeader";
import { OpsSkeleton } from "../components/shared/OpsSkeleton";
import { useAgents } from "../hooks/useAgents";
import { useAgentsTable } from "../hooks/useAgentsTable";
import { useCampaignActivities } from "../hooks/useCampaignActivities";
import { useCampaigns } from "../hooks/useCampaigns";
import type { Agent } from "../types/agent";
import type { Campaign } from "../types/campaign";
import { opsSectionByKey } from "../utils/sections";

/**
 * El maestro de agentes de una campaña: consultar, ordenar y paginar (T-013).
 *
 * **De solo lectura.** Las acciones de la fila se limitan a abrir el detalle con lo que la lista ya
 * trajo: el alta es T-015, la edición T-016 y activar/inactivar T-017, y cada una necesita su
 * formulario o su confirmación.
 *
 * El orden, la paginación y el conteo se calculan en cliente **porque el contrato no los ofrece**:
 * `GET /agentes` filtra por campaña y estado y devuelve el arreglo completo (Anexo A §4). No es una
 * preferencia, es lo único que se puede hacer sin inventarle parámetros al backend.
 *
 * Reemplaza al banco de pruebas del selector múltiple que ocupaba esta ruta mientras T-012 no tenía
 * pantalla donde verificarse. `AgentMultiSelect` sigue en pie para las asignaciones masivas de
 * turnos y descansos (BL-04, BL-05), que es para lo que se construyó.
 */

// Identidad estable para los estados sin datos: un `[]` nuevo por render invalidaría los `useMemo`
// del orden y del recorte en cada pasada. Mismo recurso que `AgentMultiSelect`.
const NO_AGENTS: readonly Agent[] = [];
const NO_CAMPAIGNS: readonly Campaign[] = [];

/**
 * El copy del vacío, armado con los dos filtros que de verdad se aplicaron.
 *
 * No sale del `emptyReason` del recurso: con la campaña siempre puesta, ese valor es siempre
 * "filtered" y no distingue la campaña sin agentes de la campaña sin agentes **activos**, que es la
 * diferencia que manda a buscar el interruptor de inactivos.
 */
function buildEmptyMessage(campaignName: string, includeInactive: boolean): string {
  return includeInactive
    ? `No hay agentes en ${campaignName}`
    : `No hay agentes activos en ${campaignName}. Probá incluir a los inactivos.`;
}

interface AgentsPanelProps {
  campaign: Campaign;
  includeInactive: boolean;
}

/**
 * La lista de la campaña elegida.
 *
 * Va aparte de la vista porque el catálogo de actividades se pide por campaña
 * (`GET /campanas/{id}/actividades`): este componente solo se monta con una campaña resuelta, así
 * que el hook recibe un id y no un `string | null` que habría que custodiar en cada render.
 */
function AgentsPanel({ campaign, includeInactive }: AgentsPanelProps) {
  const { state, retry } = useAgents({ campaignId: campaign.id, includeInactive });
  const {
    activities,
    isLoading: activitiesLoading,
    error: activitiesError,
    reload: reloadActivities,
  } = useCampaignActivities(campaign.id);

  // El estado vacío igual trae su `data`, así que la lista sale de los dos estados con datos.
  const agents: readonly Agent[] =
    state.status === "success" || state.status === "empty" ? state.data : NO_AGENTS;

  // La campaña y el interruptor viajan como clave de reinicio: cambiarlos cambia la lista entera, y
  // la página 3 de una campaña no significa nada en la otra.
  const table = useAgentsTable({
    agents,
    resetKey: `${campaign.id}:${includeInactive}`,
  });

  return (
    <section className="panel anim-up px-[22px] py-5" style={{ animationDelay: ".15s" }}>
      <header className="mb-3">
        <h2 className="text-[13px] font-semibold tracking-wide text-[var(--text)]">
          Agentes de {campaign.name}
        </h2>
      </header>

      {/* El catálogo de actividades es una lectura aparte de la del maestro y puede fallar sola:
          los agentes igual se listan, pero sus actividades habilitadas quedan como un conteo sin
          nombre ni color. Se avisa en una línea, con reintento, en vez de dejar la celda muda. Va
          antes de los estados de la lista porque no depende de ellos. */}
      {activitiesError !== null && (
        <p className="mb-3 text-[12px] text-[var(--accent-800)]">
          No se pudieron cargar las actividades de la campaña: {activitiesError.message}{" "}
          <button type="button" onClick={reloadActivities} className="font-medium underline">
            Reintentar
          </button>
        </p>
      )}

      {/* Una página entera de filas: es lo que va a ocupar la respuesta. */}
      {state.status === "loading" && <OpsSkeleton rows={8} label="Cargando agentes…" />}

      {state.status === "error" && <ErrorState message={state.error.message} onRetry={retry} />}

      {state.status === "empty" && (
        <EmptyState message={buildEmptyMessage(campaign.name, includeInactive)} />
      )}

      {state.status === "success" && (
        <div className="flex flex-col gap-3">
          <div className="overflow-x-auto">
            <AgentsTable
              rows={table.rows}
              sort={table.sort}
              onToggleSort={table.toggleSort}
              campaignName={campaign.name}
              activities={activities}
              activitiesLoading={activitiesLoading}
            />
          </div>

          <AgentsPagination
            page={table.page}
            pageCount={table.pageCount}
            total={table.total}
            range={table.range}
            onGoToPage={table.goToPage}
          />
        </div>
      )}
    </section>
  );
}

export function AgentesView() {
  const section = opsSectionByKey("agentes");
  const { state: campaignsState, retry: retryCampaigns } = useCampaigns();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [includeInactive, setIncludeInactive] = useState(false);

  const campaigns: readonly Campaign[] =
    campaignsState.status === "success" ? campaignsState.data : NO_CAMPAIGNS;

  // La campaña se deriva en vez de guardarse: así la primera del catálogo queda elegida sin un
  // efecto que la escriba después del primer render, y una elección que ya no está en el catálogo
  // —una campaña deshabilitada entre dos cargas— cae en la primera en vez de dejar la vista muda.
  const selected = campaigns.find((it) => it.id === selectedId) ?? campaigns[0] ?? null;

  return (
    <div className="flex flex-col gap-[22px]">
      <OpsPageHeader section={section} />

      <section className="panel anim-up px-[22px] py-5" style={{ animationDelay: ".1s" }}>
        {campaignsState.status === "loading" && (
          <OpsSkeleton rows={1} label="Cargando campañas…" />
        )}

        {campaignsState.status === "error" && (
          <ErrorState message={campaignsState.error.message} onRetry={retryCampaigns} />
        )}

        {/* `useCampaigns` deja afuera las deshabilitadas, y el combo hereda ese recorte: una
            campaña retirada de la operación no es sobre la que se consulta el maestro. No es que
            el backend lo impida —`GET /agentes` filtra por campaña sin mirar si está habilitada, y
            su 422 es solo para un id mal formado—, es que no hay nada que hacer ahí. */}
        {campaignsState.status === "empty" && (
          <EmptyState message="Todavía no hay campañas habilitadas. El maestro de agentes se consulta por campaña." />
        )}

        {selected !== null && (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            <label className="flex items-center gap-2.5 text-[13px] text-[var(--text)]">
              Campaña
              <Select
                value={selected.id}
                onChange={(event) => setSelectedId(event.target.value)}
                className="min-w-[200px]"
              >
                {campaigns.map((campaign) => (
                  <option key={campaign.id} value={campaign.id}>
                    {campaign.name}
                  </option>
                ))}
              </Select>
            </label>

            {/* El texto va como hermano del `Switch` y repite su `label`, que es como el chasis arma
                este control: el botón lleva el nombre accesible y el `span` lo hace visible. */}
            <div className="flex items-center gap-2.5">
              <Switch
                checked={includeInactive}
                label="Incluir agentes inactivos"
                onChange={() => setIncludeInactive((it) => !it)}
              />
              <span className="text-[13px] text-[var(--neutral-700)]">
                Incluir agentes inactivos
              </span>
            </div>
          </div>
        )}
      </section>

      {selected !== null && (
        // La campaña es parte de la identidad del panel: al cambiarla se monta uno nuevo, y el
        // detalle de fila abierto de la campaña anterior no sobrevive al cambio.
        <AgentsPanel key={selected.id} campaign={selected} includeInactive={includeInactive} />
      )}
    </div>
  );
}
