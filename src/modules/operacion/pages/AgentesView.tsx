"use client";

import { useMemo, useState } from "react";

import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { useToast } from "@/lib/hooks/useToast";

import { AgentActivityRemoval } from "../components/agents/AgentActivityRemoval";
import { AgentBulkTemplate } from "../components/agents/AgentBulkTemplate";
import { AgentForm } from "../components/agents/AgentForm";
import { AgentsFilters } from "../components/agents/AgentsFilters";
import { AgentsTable } from "../components/agents/AgentsTable";
import { AgentStatusConfirmation } from "../components/agents/AgentStatusConfirmation";
import { OpsPageHeader } from "../components/layout/OpsPageHeader";
import { ConfirmDialog } from "../components/shared/ConfirmDialog";
import { FloatingMenu, type FloatingMenuItem } from "../components/shared/FloatingMenu";
import { OpsModal } from "../components/shared/OpsModal";
import { OpsSkeleton } from "../components/shared/OpsSkeleton";
import { OpsToast } from "../components/shared/OpsToast";
import { ShiftAssignmentForm } from "../components/shifts/ShiftAssignmentForm";
import { useAgentActivities } from "../hooks/useAgentActivities";
import { useAgents } from "../hooks/useAgents";
import { useAgentsFilters, type AgentsFiltersState } from "../hooks/useAgentsFilters";
import { useAgentsTable } from "../hooks/useAgentsTable";
import { useCampaignActivities } from "../hooks/useCampaignActivities";
import { useOpsPermissions } from "../hooks/useOpsPermissions";
import { useOpsCampaign } from "../store/OpsCampaignProvider";
import type { Activity } from "../types/activity";
import type { Agent } from "../types/agent";
import type { Campaign } from "../types/campaign";
import { countAgentsByActivity, sortActivitiesByOrder } from "../utils/activitiesFilters";
import { filterAgents, matchesAgentStatus, type AgentStatusFilter } from "../utils/agentsFilters";
import { agentsLabel } from "../utils/format";
import { opsSectionByKey } from "../utils/sections";
import type { OperatingRange } from "../utils/shiftTemplateForm";

/**
 * El maestro de agentes de una campaña: quién está y qué puede hacer cada uno (T-013 a T-017).
 *
 * Las actividades se habilitan sobre la tabla. El alta y la edición comparten el mismo formulario; el
 * cambio de estado va en su propio diálogo porque es una sola decisión.
 */

// Identidad estable para los estados sin datos: un `[]` nuevo por render invalidaría los `useMemo`
// del filtro y del orden en cada pasada. Mismo recurso que `AgentMultiSelect`.
const NO_AGENTS: readonly Agent[] = [];

/**
 * El aviso después de activar o inactivar a alguien (T-017).
 *
 * El cambio puede sacar a la fila de la vista que se está mirando. Se dice: sin esta línea parecería que
 * la fila se perdió.
 */
function buildStatusToggleMessage(agent: Agent, status: AgentStatusFilter): string {
  const becameInactive = agent.status === "inactive";
  const wording = becameInactive ? "quedó inactivo" : "quedó activo";

  if (!matchesAgentStatus(agent, status)) {
    return `${agent.full_name} ${wording} y salió de esta lista`;
  }

  return becameInactive
    ? `${agent.full_name} ${wording}: no va a aparecer al programar semanas nuevas`
    : `${agent.full_name} ${wording} y vuelve a aparecer al programar semanas nuevas`;
}

type OpenMenu =
  | { kind: "agent"; agent: Agent; anchor: DOMRect }
  | { kind: "activity"; activity: Activity; anchor: DOMRect };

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
  /**
   * Si puede asignar turnos (T-036), que es un permiso aparte del maestro.
   *
   * Lo que la asignación escribe son turnos, no agentes: el agente no cambia —el turno se guarda
   * por agente y día— y quien contesta es `require_ops_write` de `/asignaciones-turno`. Por eso
   * cuelga de la sub-pestaña "turnos" de la matriz de T-008 y no de "agentes", aunque hoy ningún
   * rol tenga una sin la otra.
   */
  canAssignShift: boolean;
}

/**
 * Los filtros y la lista de la campaña elegida.
 *
 * Va aparte de la vista porque el catálogo de actividades se pide por campaña
 * (`GET /campanas/{id}/actividades`): este componente solo se monta con una campaña resuelta, así
 * que el hook recibe un id y no un `string | null` que habría que custodiar en cada render.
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
  canAssignShift,
}: AgentsPanelProps) {
  // Todos, también los inactivos: los conteos de cada vista salen de la misma lectura.
  const { state, retry, refresh } = useAgents({ campaignId: campaign.id, status: null });
  const toast = useToast();
  // El agente que se está editando, o `null` cuando el modal está dando de alta. Es el mismo
  // formulario: lo que cambia es si arranca precargado.
  const [editing, setEditing] = useState<Agent | null>(null);
  // El agente cuyo cambio de estado está esperando confirmación, o `null` si no hay ninguno.
  const [togglingStatus, setTogglingStatus] = useState<Agent | null>(null);
  // El agente al que se le está asignando un turno (T-036), o `null` si no hay ninguno.
  const [assigningShift, setAssigningShift] = useState<Agent | null>(null);
  // Hay un lote de carga masiva viajando. Vive acá y no en el panel porque lo que sostiene es el
  // cierre del modal, que es de esta vista (T-020).
  const [isBulkSending, setBulkSending] = useState(false);
  const {
    activities,
    isLoading: activitiesLoading,
    error: activitiesError,
    reload: reloadActivities,
  } = useCampaignActivities(campaign.id);

  // Lo último que se leyó, también mientras se relee después de guardar: vaciar la tabla en cada clic la
  // haría parpadear.
  const agents = state.data ?? NO_AGENTS;

  const columns = useMemo(
    () => sortActivitiesByOrder(activities.filter((it) => it.is_enabled)),
    [activities],
  );
  const enabledIds = useMemo(() => new Set(columns.map((it) => it.id)), [columns]);
  const allowed = useAgentActivities({ agents, enabledIds, onSettled: refresh });

  const visible = useMemo(
    () => filterAgents(agents, filters.clientFilters),
    [agents, filters.clientFilters],
  );
  const table = useAgentsTable(visible);
  const { idsOf } = allowed;
  const countByActivity = useMemo(
    () => countAgentsByActivity(visible.map((it) => ({ allowed_activity_ids: idsOf(it) }))),
    [visible, idsOf],
  );
  const filteredActivity = activities.find((it) => it.id === filters.filters.activityId) ?? null;

  const [menu, setMenu] = useState<OpenMenu | null>(null);
  // Quitar una actividad espera a que se revise si ya está programada.
  const [removing, setRemoving] = useState<{ agent: Agent; activity: Activity } | null>(null);
  // Habilitar una actividad a todos los que se ven espera confirmación.
  const [enablingAll, setEnablingAll] = useState<Activity | null>(null);
  const withoutEnabling =
    enablingAll === null ? [] : visible.filter((it) => !idsOf(it).includes(enablingAll.id));

  function toggleActivity(agent: Agent, activity: Activity) {
    if (idsOf(agent).includes(activity.id)) setRemoving({ agent, activity });
    else allowed.setAllowed([agent], activity.id, true);
  }

  function menuItems(open: OpenMenu): FloatingMenuItem[] {
    if (open.kind === "activity") {
      const { activity } = open;
      const isFiltered = filters.filters.activityId === activity.id;
      return [
        {
          label: isFiltered ? "Ver a todos" : "Ver solo a quienes la tienen",
          onSelect: () => filters.setActivity(isFiltered ? null : activity.id),
        },
        ...(canWrite
          ? [
              {
                label: "Habilitarla a los que se ven…",
                onSelect: () => setEnablingAll(activity),
                disabled: (countByActivity[activity.id] ?? 0) === visible.length,
                hint: "Ya la tienen todos",
              },
            ]
          : []),
      ];
    }
    const { agent } = open;
    return [
      ...(canWrite ? [{ label: "Editar…", onSelect: () => setEditing(agent) }] : []),
      ...(canAssignShift
        ? [
            {
              label: "Asignar turno…",
              onSelect: () => setAssigningShift(agent),
              disabled: agent.status !== "active",
              hint: "Está inactivo",
            },
          ]
        : []),
      ...(canWrite
        ? [
            {
              label: agent.status === "active" ? "Inactivar…" : "Activar…",
              onSelect: () => setTogglingStatus(agent),
            },
          ]
        : []),
    ];
  }

  // El horario operativo de la campaña, para el aviso del panel de asignación. Acá la campaña está
  // siempre resuelta —este componente solo se monta con una—, así que no hay un caso `null` que
  // custodiar, al revés que en la biblioteca de turnos.
  const operatingRange = useMemo<OperatingRange>(
    () => ({
      campaignName: campaign.name,
      operatingStart: campaign.operating_start,
      operatingEnd: campaign.operating_end,
    }),
    [campaign],
  );

  function closeForm() {
    setEditing(null);
    onCloseCreate();
  }

  /**
   * Después de que el lote dejó el turno asignado (T-036).
   *
   * **No cierra el panel ni refresca la lista.** El resultado —qué día entró y cuál se saltó con su
   * motivo— se lee en el panel, y cerrarlo se llevaría puesto lo único que dice qué pasó. El maestro
   * tampoco cambió: el turno se guarda por agente y día, no como un campo del agente, así que
   * `GET /agentes` devolvería exactamente lo mismo.
   */
  function handleShiftAssigned(agent: Agent) {
    // El copy no dice "la semana entera": el lote puede haber dejado días afuera —un descanso le gana
    // al turno— y el que sabe cuáles es el panel, que sigue abierto con el detalle.
    toast.show(`Se guardó la asignación de ${agent.full_name}`);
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
      <AgentsFilters
        status={filters.filters.status}
        onStatusChange={filters.setStatus}
        counts={{
          active: agents.filter((it) => matchesAgentStatus(it, "active")).length,
          "no-activities": agents.filter((it) => matchesAgentStatus(it, "no-activities")).length,
          inactive: agents.filter((it) => matchesAgentStatus(it, "inactive")).length,
          all: agents.length,
        }}
        draftQuery={filters.draftQuery}
        onDraftQueryChange={filters.setDraftQuery}
        activityName={
          filters.filters.activityId === null
            ? null
            : (filteredActivity?.name ?? "una actividad que no está en el catálogo")
        }
        onClearActivity={() => filters.setActivity(null)}
      />

      {canWrite && columns.length > 0 && agents.length > 0 && (
        <p role="status" className="text-[12px] text-[var(--neutral-700)]">
          {removing !== null
            ? "Revisando si ya la tiene programada…"
            : allowed.isSaving
              ? "Guardando…"
              : "Tocá una celda para habilitar o quitar esa actividad. El nombre abre la ficha."}
        </p>
      )}

      {/* El catálogo es una lectura aparte y puede fallar sola: los agentes se listan igual, sin sus
          columnas de actividades. */}
      {activitiesError !== null && (
        <p className="text-[12px] text-[var(--accent-800)]">
          No se pudieron cargar las actividades de la campaña: {activitiesError.message}{" "}
          <button type="button" onClick={reloadActivities} className="font-medium underline">
            Reintentar
          </button>
        </p>
      )}
      {allowed.error !== null && (
        <ErrorState message={`No se pudo guardar el cambio: ${allowed.error.message}`} />
      )}
      {state.status === "error" && <ErrorState message={state.error.message} onRetry={retry} />}

      {state.status === "loading" && state.data === null ? (
        <OpsSkeleton rows={8} label="Cargando agentes…" />
      ) : state.status !== "error" && agents.length === 0 ? (
        <EmptyState message={`Todavía no hay agentes en ${campaign.name}.`} />
      ) : state.status !== "error" && visible.length === 0 ? (
        <EmptyState message="Nadie cumple con estos filtros." />
      ) : (
        agents.length > 0 && (
          <AgentsTable
            rows={table.rows}
            sort={table.sort}
            onToggleSort={table.toggleSort}
            activities={columns}
            idsOf={idsOf}
            countByActivity={countByActivity}
            activityId={filters.filters.activityId}
            onOpenActivity={(activity, anchor) => setMenu({ kind: "activity", activity, anchor })}
            {...(canWrite ? { onToggleActivity: toggleActivity, onEdit: setEditing } : {})}
            {...(canWrite || canAssignShift
              ? {
                  onOpenActions: (agent: Agent, anchor: DOMRect) =>
                    setMenu({ kind: "agent", agent, anchor }),
                }
              : {})}
          />
        )
      )}

      {menu !== null && (
        <FloatingMenu
          label={menu.kind === "agent" ? `Acciones de ${menu.agent.full_name}` : menu.activity.name}
          anchor={menu.anchor}
          items={menuItems(menu)}
          onClose={() => setMenu(null)}
        />
      )}

      {removing !== null && (
        <AgentActivityRemoval
          key={`${removing.agent.id}|${removing.activity.id}`}
          agent={removing.agent}
          activity={removing.activity}
          onConfirm={() => {
            allowed.setAllowed([removing.agent], removing.activity.id, false);
            setRemoving(null);
          }}
          onClose={() => setRemoving(null)}
        />
      )}

      <OpsModal isOpen={enablingAll !== null} onClose={() => setEnablingAll(null)}>
        {enablingAll !== null && (
          <ConfirmDialog
            title={`Habilitar ${enablingAll.name}`}
            confirmLabel="Habilitar"
            onConfirm={() => {
              allowed.setAllowed(withoutEnabling, enablingAll.id, true);
              setEnablingAll(null);
            }}
            onClose={() => setEnablingAll(null)}
          >
            Se le habilita a {agentsLabel(withoutEnabling.length)}: los que se ven y todavía no la
            tienen.
          </ConfirmDialog>
        )}
      </OpsModal>

      {/* El formulario se monta recién al abrirse —`Modal` no renderiza nada cerrado—, así que cada
          alta arranca vacía y cada edición precargada con el agente de su fila, sin tener que
          limpiar ni recargar nada a mano. */}
      <OpsModal isOpen={isCreateOpen || editing !== null} onClose={closeForm}>
        <AgentForm
          campaignId={campaign.id}
          campaignName={campaign.name}
          campaigns={campaigns}
          originalActivities={activities}
          {...(editing === null ? {} : { agent: editing })}
          onSaved={handleSaved}
          onCancel={closeForm}
        />
      </OpsModal>

      {/* Modal propio, y no un paso del formulario: el cambio de estado se pide desde la fila y no
          arrastra nada de lo que se haya tipeado en una edición. Se monta recién al abrirse, así que
          un intento fallido no deja su error esperando al siguiente agente. */}
      <OpsModal isOpen={togglingStatus !== null} onClose={() => setTogglingStatus(null)}>
        {togglingStatus !== null && (
          <AgentStatusConfirmation
            agent={togglingStatus}
            onToggled={handleStatusToggled}
            onCancel={() => setTogglingStatus(null)}
          />
        )}
      </OpsModal>

      {/* Modal propio, igual que el cambio de estado: la asignación se pide desde la fila y no
          arrastra nada de la edición. Se monta recién al abrirse, así que cada agente arranca con el
          panel vacío y sin el resultado del anterior. */}
      <OpsModal isOpen={assigningShift !== null} onClose={() => setAssigningShift(null)}>
        {assigningShift !== null && (
          <ShiftAssignmentForm
            agent={assigningShift}
            campaignName={campaign.name}
            operatingRange={operatingRange}
            onAssigned={() => handleShiftAssigned(assigningShift)}
            onClose={() => setAssigningShift(null)}
          />
        )}
      </OpsModal>

      {/* La plantilla vive en este panel y no en la vista porque necesita el catálogo de la campaña
          que acá ya está cargado: las filas de ejemplo llevan sus actividades reales. */}
      {/* El cierre se ignora mientras el lote viaja: `Modal` cierra con Escape y con clic en el
          fondo, y desmontar el panel a mitad del envío perdería el resultado y dejaría reabrirlo para
          mandar de nuevo filas que ya entraron. El `Modal` es del portal y no se toca (T-001 §1.2),
          así que lo que se sostiene es el `onClose` que recibe. */}
      <OpsModal isOpen={isTemplateOpen} onClose={isBulkSending ? () => {} : onCloseTemplate}>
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
      </OpsModal>

      {toast.message !== null && <OpsToast message={toast.message} />}
    </>
  );
}

export function AgentesView() {
  const section = opsSectionByKey("agentes");
  const { campaigns, state: campaignsState, campaign: selected } = useOpsCampaign();
  const filters = useAgentsFilters();
  const { canWrite } = useOpsPermissions();
  const [isCreateOpen, setCreateOpen] = useState(false);
  const [isTemplateOpen, setTemplateOpen] = useState(false);

  // El líder consulta el maestro pero no lo edita (matriz de T-008): sin permiso de escritura no
  // hay botón, igual que no hay endpoint que le conteste. Sin campaña resuelta tampoco: el alta es
  // en una campaña, y sin catálogo no hay ninguna donde ponerlo.
  const canCreate = canWrite("agentes") && selected !== null;

  return (
    // El alto de la ventana menos el margen del módulo (`py-7`), arriba y abajo.
    <div className="flex h-[calc(100vh-56px)] min-h-[460px] flex-col gap-3">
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

      {/* Sin campaña activa no hay maestro que consultar. El error del catálogo no se repite acá:
          lo muestra el selector de la cabecera, con su reintento, que es de quien es la lectura.
          El vacío sí, porque acá explica por qué esta pantalla no tiene nada que mostrar: una
          campaña retirada de la operación no es sobre la que se consulta el maestro. No es que el
          backend lo impida —`GET /agentes` filtra por campaña sin mirar si está habilitada, y su
          422 es solo para un id mal formado—, es que no hay nada que hacer ahí. */}
      {selected === null ? (
        (campaignsState.status === "loading" || campaignsState.status === "empty") && (
          <section className="panel anim-up px-[22px] py-5" style={{ animationDelay: ".1s" }}>
            {campaignsState.status === "loading" ? (
              <OpsSkeleton rows={1} label="Cargando campañas…" />
            ) : (
              <EmptyState message="Todavía no hay campañas habilitadas. El maestro de agentes se consulta por campaña." />
            )}
          </section>
        )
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
          canAssignShift={canWrite("turnos")}
        />
      )}
    </div>
  );
}
