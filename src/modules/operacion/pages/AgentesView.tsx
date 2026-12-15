"use client";

import { useMemo, useState } from "react";

import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Modal } from "@/components/ui/Modal";
import { Toast } from "@/components/ui/Toast";
import { useToast } from "@/lib/hooks/useToast";

import { AgentBulkTemplate } from "../components/agents/AgentBulkTemplate";
import { AgentForm } from "../components/agents/AgentForm";
import { AgentsFilters } from "../components/agents/AgentsFilters";
import { AgentsPagination } from "../components/agents/AgentsPagination";
import { AgentsTable } from "../components/agents/AgentsTable";
import { AgentStatusConfirmation } from "../components/agents/AgentStatusConfirmation";
import { OpsPageHeader } from "../components/layout/OpsPageHeader";
import { OpsSkeleton } from "../components/shared/OpsSkeleton";
import { useAgents } from "../hooks/useAgents";
import { useAgentsFilters, type AgentsFiltersState } from "../hooks/useAgentsFilters";
import { useAgentsTable } from "../hooks/useAgentsTable";
import { useCampaignActivities } from "../hooks/useCampaignActivities";
import { useCampaigns } from "../hooks/useCampaigns";
import { useOpsPermissions } from "../hooks/useOpsPermissions";
import type { Agent } from "../types/agent";
import type { Campaign } from "../types/campaign";
import { filterAgents, type AgentStatusFilter } from "../utils/agentsFilters";
import { opsSectionByKey } from "../utils/sections";

/**
 * El maestro de agentes de una campaña: consultar, filtrar, buscar, ordenar y paginar (T-013 y
 * T-014), dar de alta (T-015), editar (T-016) y activar o inactivar (T-017).
 *
 * El alta y la edición comparten el mismo modal y el mismo formulario: lo que cambia es si arranca
 * vacío o precargado con el agente de la fila. El cambio de estado va en su propio modal porque no
 * es una edición del maestro: es una sola decisión, con su propia confirmación.
 *
 * El reparto de los filtros no es una preferencia, es lo único que se puede hacer sin inventarle
 * parámetros al backend: `GET /agentes` filtra por campaña y estado y devuelve el arreglo completo
 * (Anexo A §4), así que la búsqueda, la actividad habilitada, el orden y la paginación se resuelven
 * sobre esa respuesta.
 */

// Identidad estable para los estados sin datos: un `[]` nuevo por render invalidaría los `useMemo`
// del filtro, del orden y del recorte en cada pasada. Mismo recurso que `AgentMultiSelect`.
const NO_AGENTS: readonly Agent[] = [];
const NO_CAMPAIGNS: readonly Campaign[] = [];

/**
 * El copy del vacío cuando la consulta no trajo a nadie, armado con los dos filtros que viajaron.
 *
 * No sale del `emptyReason` del recurso: con la campaña siempre puesta, ese valor es siempre
 * "filtered" y no distingue la campaña sin agentes de la campaña sin agentes **activos**, que es la
 * diferencia que manda a cambiar el estado elegido.
 */
function buildQueryEmptyMessage(campaignName: string, status: AgentStatusFilter): string {
  switch (status) {
    case "active":
      return `No hay agentes activos en ${campaignName}. Probá con otro estado.`;
    case "inactive":
      return `No hay agentes inactivos en ${campaignName}.`;
    case "all":
      return `No hay agentes en ${campaignName}.`;
  }
}

/**
 * El aviso después de activar o inactivar a alguien (T-017).
 *
 * El cambio de estado puede sacar a la fila de la lista que se está mirando: con "Activos" elegido,
 * inactivar al agente lo deja fuera de la consulta. Se dice, por lo mismo que se dice al dar de alta
 * con "Inactivos" puesto: el cambio funcionó, y sin esta línea parecería que la fila se perdió.
 */
function buildStatusToggleMessage(agent: Agent, status: AgentStatusFilter): string {
  const becameInactive = agent.status === "inactive";
  const wording = becameInactive ? "quedó inactivo" : "quedó activo";

  if ((status === "active" && becameInactive) || (status === "inactive" && !becameInactive)) {
    const label = status === "active" ? "Activos" : "Inactivos";
    return `${agent.full_name} ${wording} y salió de esta lista: el estado filtrado es "${label}"`;
  }

  return becameInactive
    ? `${agent.full_name} ${wording}: no va a aparecer al programar semanas nuevas`
    : `${agent.full_name} ${wording} y vuelve a aparecer al programar semanas nuevas`;
}

interface AgentsPanelProps {
  campaigns: readonly Campaign[];
  campaign: Campaign;
  filters: AgentsFiltersState;
  /** El alta está abierta. La decide la vista, que es donde vive el botón. */
  isCreateOpen: boolean;
  onCloseCreate: () => void;
  /** La plantilla de carga masiva está abierta (T-018), por el mismo motivo que el alta. */
  isTemplateOpen: boolean;
  onCloseTemplate: () => void;
  /** Si quien mira puede escribir: de eso dependen el alta y la acción "Editar" de la fila. */
  canWrite: boolean;
}

/**
 * Los filtros y la lista de la campaña elegida.
 *
 * Va aparte de la vista porque el catálogo de actividades se pide por campaña
 * (`GET /campanas/{id}/actividades`): este componente solo se monta con una campaña resuelta, así
 * que el hook recibe un id y no un `string | null` que habría que custodiar en cada render. Monta
 * los dos paneles —controles y lista— porque el filtro de actividad necesita ese mismo catálogo.
 *
 * El formulario de alta también se monta acá, y no en la vista, por ese mismo catálogo: elegir las
 * actividades del agente necesita el que ya está cargado, y pedirlo de nuevo arriba traería dos
 * lecturas de lo mismo cada vez que se abre el alta.
 */
function AgentsPanel({
  campaigns,
  campaign,
  filters,
  isCreateOpen,
  onCloseCreate,
  isTemplateOpen,
  onCloseTemplate,
  canWrite,
}: AgentsPanelProps) {
  const { state, retry, refresh } = useAgents({
    campaignId: campaign.id,
    status: filters.statusQuery,
  });
  const toast = useToast();
  // El agente que se está editando, o `null` cuando el modal está dando de alta. Es el mismo
  // formulario: lo que cambia es si arranca precargado.
  const [editing, setEditing] = useState<Agent | null>(null);
  // El agente cuyo cambio de estado está esperando confirmación, o `null` si no hay ninguno.
  const [togglingStatus, setTogglingStatus] = useState<Agent | null>(null);
  // Hay un lote de carga masiva viajando. Vive acá y no en el panel porque lo que sostiene es el
  // cierre del modal, que es de esta vista (T-020).
  const [isBulkSending, setBulkSending] = useState(false);
  const {
    activities,
    isLoading: activitiesLoading,
    error: activitiesError,
    reload: reloadActivities,
  } = useCampaignActivities(campaign.id);

  // El estado vacío igual trae su `data`, así que la lista sale de los dos estados con datos.
  const agents: readonly Agent[] =
    state.status === "success" || state.status === "empty" ? state.data : NO_AGENTS;

  const visible = useMemo(
    () => filterAgents(agents, filters.clientFilters),
    [agents, filters.clientFilters],
  );

  // Los cuatro filtros viajan como clave de reinicio: cambiar cualquiera cambia la lista, y la
  // página 3 de una búsqueda no significa nada en la siguiente.
  const table = useAgentsTable({
    agents: visible,
    resetKey: [
      campaign.id,
      filters.filters.status,
      filters.filters.activityId ?? "",
      filters.filters.query,
    ].join(":"),
  });

  // La consulta trajo agentes pero los filtros de cliente no dejaron ninguno: es un vacío distinto
  // del que informa el recurso, y el que se arregla con el botón de limpiar.
  const emptiedByClientFilters = state.status === "success" && visible.length === 0;

  function closeForm() {
    setEditing(null);
    onCloseCreate();
  }

  function handleStatusToggled(agent: Agent) {
    setTogglingStatus(null);
    // Lo mismo que después de guardar el formulario: el recurso quedó viejo, no en error. De paso
    // cubre a los selectores, que se arman con esta misma respuesta.
    refresh();
    toast.show(buildStatusToggleMessage(agent, filters.filters.status));
  }

  /**
   * Después de una carga masiva (T-020).
   *
   * No cierra el modal: el resultado —qué entró y qué se saltó— se lee ahí, y cerrarlo por su cuenta
   * se llevaría puesto lo único que dice qué pasó con las filas que no entraron.
   */
  function handleBulkLoaded(created: number) {
    refresh();
    const plural = created === 1 ? "1 agente" : `${created} agentes`;
    // Los agentes nacen activos, igual que en el alta individual: con "Inactivos" puesto la carga
    // funcionó y aun así la lista no muestra a nadie nuevo.
    toast.show(
      filters.filters.status === "inactive"
        ? `Se cargaron ${plural} y están activos: no aparecen con el estado "Inactivos"`
        : `Se ${created === 1 ? "cargó" : "cargaron"} ${plural} al maestro`,
    );
  }

  function handleSaved(agent: Agent) {
    const wasEditing = editing !== null;
    closeForm();
    // Vuelve a pedir la lista, que es lo que hace que el cambio aparezca sin recargar la página.
    // `refresh` y no `retry`: el recurso no está en error, está al día y quedó viejo. De paso cubre
    // los filtros y los selectores, que se arman con esta misma respuesta.
    refresh();

    if (wasEditing) {
      // Editar puede dejarlo fuera de la lista que se está mirando: moverlo de campaña lo saca de
      // esta consulta, y el filtro de actividad o la búsqueda pueden dejar de alcanzarlo.
      toast.show(
        agent.campaign_id === campaign.id
          ? `Se guardaron los cambios de ${agent.full_name}`
          : `${agent.full_name} se movió a otra campaña y ya no aparece en esta lista`,
      );
      return;
    }

    // El agente nace activo, así que con el estado en "Inactivos" la lista no lo va a mostrar
    // aunque se haya creado bien. Se avisa en vez de dejar a alguien buscándolo.
    toast.show(
      filters.filters.status === "inactive"
        ? `${agent.full_name} se creó y está activo: no aparece con el estado "Inactivos"`
        : `${agent.full_name} se agregó al maestro`,
    );
  }

  return (
    <>
      <section className="panel anim-up px-[22px] py-5" style={{ animationDelay: ".1s" }}>
        <AgentsFilters
          campaigns={campaigns}
          campaignId={campaign.id}
          onCampaignChange={filters.setCampaign}
          status={filters.filters.status}
          onStatusChange={filters.setStatus}
          activities={activities}
          activitiesLoading={activitiesLoading}
          activityId={filters.filters.activityId}
          onActivityChange={filters.setActivity}
          draftQuery={filters.draftQuery}
          onDraftQueryChange={filters.setDraftQuery}
          hasFilters={filters.hasFilters}
          onClear={filters.clear}
        />
      </section>

      <section className="panel anim-up px-[22px] py-5" style={{ animationDelay: ".15s" }}>
        <header className="mb-3">
          <h2 className="text-[13px] font-semibold tracking-wide text-[var(--text)]">
            Agentes de {campaign.name}
          </h2>
        </header>

        {/* El catálogo de actividades es una lectura aparte de la del maestro y puede fallar sola:
            los agentes igual se listan, pero sus actividades habilitadas quedan como un conteo sin
            nombre ni color y el filtro de actividad se queda sin opciones. Se avisa en una línea,
            con reintento, en vez de dejar la celda muda. Va antes de los estados de la lista
            porque no depende de ellos. */}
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
          <EmptyState message={buildQueryEmptyMessage(campaign.name, filters.filters.status)} />
        )}

        {emptiedByClientFilters && (
          <EmptyState
            message={`Ningún agente de ${campaign.name} coincide con los filtros. Probá limpiarlos.`}
          />
        )}

        {state.status === "success" && visible.length > 0 && (
          <div className="flex flex-col gap-3">
            <div className="overflow-x-auto">
              <AgentsTable
                rows={table.rows}
                sort={table.sort}
                onToggleSort={table.toggleSort}
                campaignName={campaign.name}
                activities={activities}
                activitiesLoading={activitiesLoading}
                onEdit={canWrite ? setEditing : undefined}
                onToggleStatus={canWrite ? setTogglingStatus : undefined}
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

      {/* El formulario se monta recién al abrirse —`Modal` no renderiza nada cerrado—, así que cada
          alta arranca vacía y cada edición precargada con el agente de su fila, sin tener que
          limpiar ni recargar nada a mano. */}
      <Modal isOpen={isCreateOpen || editing !== null} onClose={closeForm}>
        <AgentForm
          campaignId={campaign.id}
          campaignName={campaign.name}
          campaigns={campaigns}
          originalActivities={activities}
          {...(editing === null ? {} : { agent: editing })}
          onSaved={handleSaved}
          onCancel={closeForm}
        />
      </Modal>

      {/* Modal propio, y no un paso del formulario: el cambio de estado se pide desde la fila y no
          arrastra nada de lo que se haya tipeado en una edición. Se monta recién al abrirse, así que
          un intento fallido no deja su error esperando al siguiente agente. */}
      <Modal isOpen={togglingStatus !== null} onClose={() => setTogglingStatus(null)}>
        {togglingStatus !== null && (
          <AgentStatusConfirmation
            agent={togglingStatus}
            onToggled={handleStatusToggled}
            onCancel={() => setTogglingStatus(null)}
          />
        )}
      </Modal>

      {/* La plantilla vive en este panel y no en la vista porque necesita el catálogo de la campaña
          que acá ya está cargado: las filas de ejemplo llevan sus actividades reales. */}
      {/* El cierre se ignora mientras el lote viaja: `Modal` cierra con Escape y con clic en el
          fondo, y desmontar el panel a mitad del envío perdería el resultado y dejaría reabrirlo para
          mandar de nuevo filas que ya entraron. El `Modal` es del portal y no se toca (T-001 §1.2),
          así que lo que se sostiene es el `onClose` que recibe. */}
      <Modal isOpen={isTemplateOpen} onClose={isBulkSending ? () => {} : onCloseTemplate}>
        <AgentBulkTemplate
          campaign={campaign}
          campaigns={campaigns}
          activities={activities}
          activitiesLoading={activitiesLoading}
          activitiesError={activitiesError}
          onReloadActivities={reloadActivities}
          onClose={onCloseTemplate}
          onLoaded={handleBulkLoaded}
          isSending={isBulkSending}
          onSendingChange={setBulkSending}
        />
      </Modal>

      {toast.message !== null && <Toast message={toast.message} />}
    </>
  );
}

export function AgentesView() {
  const section = opsSectionByKey("agentes");
  const { state: campaignsState, retry: retryCampaigns } = useCampaigns();
  const filters = useAgentsFilters();
  const { canWrite } = useOpsPermissions();
  const [isCreateOpen, setCreateOpen] = useState(false);
  const [isTemplateOpen, setTemplateOpen] = useState(false);

  const campaigns: readonly Campaign[] =
    campaignsState.status === "success" ? campaignsState.data : NO_CAMPAIGNS;

  // La campaña de la URL se resuelve contra el catálogo en vez de confiarse: un enlace viejo o una
  // campaña deshabilitada entre dos cargas caen en la primera del catálogo, en vez de dejar la
  // vista muda. Por eso la elección cruda queda en el hook y la resuelta se pasa hacia abajo.
  const selected = campaigns.find((it) => it.id === filters.filters.campaignId) ?? campaigns[0] ?? null;

  // El líder consulta el maestro pero no lo edita (matriz de T-008): sin permiso de escritura no
  // hay botón, igual que no hay endpoint que le conteste. Sin campaña resuelta tampoco: el alta es
  // en una campaña, y sin catálogo no hay ninguna donde ponerlo.
  const canCreate = canWrite("agentes") && selected !== null;

  return (
    <div className="flex flex-col gap-[22px]">
      <OpsPageHeader
        section={section}
        action={
          canCreate ? (
            // Las dos son de quien administra el maestro, así que comparten el permiso. La plantilla
            // va en secundario: el alta de a uno es lo que se hace todos los días.
            <div className="flex flex-wrap items-center gap-2.5">
              <Button variant="secondary" onClick={() => setTemplateOpen(true)}>
                Carga masiva
              </Button>
              <Button onClick={() => setCreateOpen(true)}>Nuevo agente</Button>
            </div>
          ) : undefined
        }
      />

      {selected === null ? (
        <section className="panel anim-up px-[22px] py-5" style={{ animationDelay: ".1s" }}>
          {campaignsState.status === "loading" && (
            <OpsSkeleton rows={1} label="Cargando campañas…" />
          )}

          {campaignsState.status === "error" && (
            <ErrorState message={campaignsState.error.message} onRetry={retryCampaigns} />
          )}

          {/* `useCampaigns` deja afuera las deshabilitadas, y el combo hereda ese recorte: una
              campaña retirada de la operación no es sobre la que se consulta el maestro. No es que
              el backend lo impida —`GET /agentes` filtra por campaña sin mirar si está habilitada,
              y su 422 es solo para un id mal formado—, es que no hay nada que hacer ahí. */}
          {campaignsState.status === "empty" && (
            <EmptyState message="Todavía no hay campañas habilitadas. El maestro de agentes se consulta por campaña." />
          )}
        </section>
      ) : (
        <AgentsPanel
          campaigns={campaigns}
          campaign={selected}
          filters={filters}
          isCreateOpen={isCreateOpen}
          onCloseCreate={() => setCreateOpen(false)}
          isTemplateOpen={isTemplateOpen}
          onCloseTemplate={() => setTemplateOpen(false)}
          canWrite={canWrite("agentes")}
        />
      )}
    </div>
  );
}
