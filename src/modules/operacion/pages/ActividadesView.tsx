"use client";

import { useMemo, useState } from "react";

import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { useToast } from "@/lib/hooks/useToast";

import { AbsenceStatusConfirmation } from "../components/absenceStatuses/AbsenceStatusConfirmation";
import { AbsenceStatusForm } from "../components/absenceStatuses/AbsenceStatusForm";
import { AbsenceStatusesTable } from "../components/absenceStatuses/AbsenceStatusesTable";
import { ActivitiesFilters } from "../components/activities/ActivitiesFilters";
import { ActivitiesTable } from "../components/activities/ActivitiesTable";
import { CatalogTabs, type CatalogTab } from "../components/activities/CatalogTabs";
import { ActivityCloneDialog } from "../components/activities/ActivityCloneDialog";
import { ActivityForm } from "../components/activities/ActivityForm";
import { ActivityStatusConfirmation } from "../components/activities/ActivityStatusConfirmation";
import { OpsPageHeader } from "../components/layout/OpsPageHeader";
import { OpsModal } from "../components/shared/OpsModal";
import { OpsSkeleton } from "../components/shared/OpsSkeleton";
import { OpsToast } from "../components/shared/OpsToast";
import { useAbsenceStatuses } from "../hooks/useAbsenceStatuses";
import { useActivitiesFilters, type ActivitiesFiltersState } from "../hooks/useActivitiesFilters";
import { useAgents } from "../hooks/useAgents";
import { useActivityReorder } from "../hooks/useActivityReorder";
import type { ActivityCloneOutcome } from "../hooks/useActivityClone";
import { useCampaignActivities } from "../hooks/useCampaignActivities";
import { useOpsPermissions } from "../hooks/useOpsPermissions";
import { useOpsCampaign } from "../store/OpsCampaignProvider";
import type { AbsenceStatus } from "../types/absenceStatus";
import type { Activity } from "../types/activity";
import type { Agent } from "../types/agent";
import type { Campaign } from "../types/campaign";
import {
  countAgentsByActivity,
  filterActivities,
  sortActivitiesByOrder,
  type ActivityStatusFilter,
} from "../utils/activitiesFilters";
import { opsSectionByKey } from "../utils/sections";

/**
 * El catálogo de actividades de la campaña activa: consultarlo (T-023) y mantenerlo (T-024).
 *
 * El selector de color es T-025 y el orden configurable es T-026: la tabla sale en el `sort_order`
 * que configuró Planeación y las asas para cambiarlo viven en la primera columna.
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
  /** Las campañas del módulo: de ellas sale el origen al copiar un catálogo (T-030). */
  campaigns: readonly Campaign[];
  filters: ActivitiesFiltersState;
  /** El alta está abierta. La decide la vista, que es donde vive el botón. */
  isCreateOpen: boolean;
  onCloseCreate: () => void;
  /** Copiar un catálogo entero (T-030). También lo abre la vista. */
  isCloneOpen: boolean;
  onOpenClone: () => void;
  onCloseClone: () => void;
  /** Si quien mira puede escribir: de eso dependen el alta y las acciones de la fila. */
  canWrite: boolean;
}

/**
 * Los filtros y la tabla de una campaña ya resuelta.
 *
 * Va aparte de la vista porque las dos lecturas se piden por campaña: el catálogo y —para el
 * indicador de cuántos agentes tienen habilitada cada actividad— el maestro de la misma campaña.
 * Así los hooks reciben un id y no un `string | null` que habría que custodiar en cada render.
 *
 * El formulario también se monta acá, y no en la vista, por ese mismo catálogo: el aviso de nombre
 * repetido se arma contra las actividades ya cargadas, y pedirlas de nuevo arriba traería dos
 * lecturas de lo mismo cada vez que se abre el alta.
 */
function ActivitiesPanel({
  campaign,
  campaigns,
  filters,
  isCreateOpen,
  onCloseCreate,
  isCloneOpen,
  onOpenClone,
  onCloseClone,
  canWrite,
}: ActivitiesPanelProps) {
  const { activities, isLoading, error, reload } = useCampaignActivities(campaign.id);
  // Solo para después de copiar franjas: la jornada vive en el contexto de campañas, no acá.
  const { refresh: refreshCampaigns } = useOpsCampaign();
  const toast = useToast();
  // La actividad que se está editando, o `null` cuando el modal está dando de alta. Es el mismo
  // formulario: lo que cambia es si arranca precargado.
  const [editing, setEditing] = useState<Activity | null>(null);
  // La actividad cuyo cambio de estado espera confirmación, o `null` si no hay ninguna.
  const [togglingStatus, setTogglingStatus] = useState<Activity | null>(null);

  // El conteo no está en el contrato: sale de cruzar el maestro de la campaña con
  // `allowed_activity_ids`. Se piden los **activos**, que son con los que se programa y el mismo
  // número que el maestro muestra con su filtro por omisión.
  const { state: agentsState } = useAgents({ campaignId: campaign.id, status: "active" });
  const agents: readonly Agent[] =
    agentsState.status === "success" || agentsState.status === "empty"
      ? agentsState.data
      : NO_AGENTS;

  const agentCounts = useMemo(() => countAgentsByActivity(agents), [agents]);

  // El orden se guarda sobre el catálogo **completo** de la campaña: `PATCH …/actividades/orden`
  // exige todas las actividades y una lista recortada vuelve como 422. Por eso el hook recibe
  // `activities` y no `rows`, y por eso reordenar se apaga cuando hay filtros puestos: lo que se ve
  // no es el catálogo entero, así que arrastrar una fila no describiría un orden completo.
  const reorder = useActivityReorder(campaign.id, activities);
  const canReorder = canWrite && !filters.hasFilters;

  // Primero el filtro y después el orden: ordenar copia el arreglo, así que hacerlo sobre lo ya
  // recortado es menos trabajo y da el mismo resultado. Se filtra sobre `reorder.activities` —y no
  // sobre el catálogo de la caché— para que el movimiento se vea apenas se suelta la fila, sin
  // esperar a que conteste el backend.
  const rows = useMemo(
    () => sortActivitiesByOrder(filterActivities(reorder.activities, filters.clientFilters)),
    [reorder.activities, filters.clientFilters],
  );

  // El catálogo llegó y la campaña no tiene ninguna configurada. No es lo mismo que el vacío por
  // filtros, y no se arregla limpiándolos.
  const emptyCatalog = !isLoading && error === null && activities.length === 0;

  function closeForm() {
    onCloseCreate();
    setEditing(null);
  }

  function handleSaved(activity: Activity) {
    const wasEditing = editing !== null;
    closeForm();
    // Vuelve a pedir el catálogo, que es lo que hace que el cambio aparezca sin recargar la página.
    // La caché de `OpsDataProvider` es la misma que leen la paleta, la leyenda y la cobertura, así
    // que el catálogo nuevo también les llega a ellas.
    reload();

    if (wasEditing) {
      toast.show(`Se guardaron los cambios de ${activity.name}`);
      return;
    }

    // Nace activa, así que con el filtro en "Inactivas" la tabla no la va a mostrar aunque se haya
    // creado bien. Se avisa en vez de dejar a alguien buscándola.
    toast.show(
      filters.filters.status === "disabled"
        ? `${activity.name} se creó y está activa: no aparece con el estado "Inactivas"`
        : `${activity.name} se agregó al catálogo`,
    );
  }

  // Se llama cuando la copia **termina**, no cuando se cierra el diálogo: lo creado ya está, y atarlo
  // al botón de salida lo perdería cada vez que alguien cierre con Escape o con un clic en el fondo.
  // El diálogo queda abierto mostrando el resultado; lo que esto hace es que la tabla de atrás ya
  // esté al día cuando se cierre.
  function handleApplied(outcome: ActivityCloneOutcome) {
    // Igual que el alta: el catálogo nuevo lo leen también la paleta, la leyenda y la cobertura, que
    // comparten la caché de `OpsDataProvider`.
    reload();

    // La jornada de la campaña cambió en el servidor, así que la copia cacheada quedó vieja: la
    // programación y la cobertura se arman con ella. Mismo criterio que `useCampaignSlotsForm`.
    if (outcome.slotsCopied) refreshCampaigns();

    toast.show(
      outcome.created.length === 0
        ? "No se agregó ninguna actividad al catálogo"
        : outcome.created.length === 1
          ? "Se agregó 1 actividad al catálogo"
          : `Se agregaron ${outcome.created.length} actividades al catálogo`,
    );
  }

  function handleToggled(activity: Activity) {
    setTogglingStatus(null);
    reload();
    toast.show(
      activity.is_enabled
        ? `${activity.name} vuelve a ofrecerse al programar`
        : `${activity.name} ya no se ofrece al programar`,
    );
  }

  return (
    <>
      <ActivitiesFilters
        status={filters.filters.status}
        onStatusChange={filters.setStatus}
        counts={{
          enabled: activities.filter((it) => it.is_enabled).length,
          disabled: activities.filter((it) => !it.is_enabled).length,
          all: activities.length,
        }}
        draftQuery={filters.draftQuery}
        onDraftQueryChange={filters.setDraftQuery}
      />

      <div>
        {isLoading && <OpsSkeleton rows={6} label="Cargando actividades…" />}

        {error !== null && <ErrorState message={error.message} onRetry={reload} />}

        {emptyCatalog && (
          <div className="flex flex-col items-center gap-3">
            <EmptyState message="Esta campaña todavía no tiene actividades configuradas." />
            {/* El objetivo de T-030 es que una campaña vacía quede operativa en un clic, y este es
                el clic: el vacío es donde se descubre que falta el catálogo. */}
            {canWrite && (
              <Button onClick={onOpenClone}>Copiar desde otra campaña o plantilla</Button>
            )}
          </div>
        )}

        {!isLoading && error === null && activities.length > 0 && (
          <>
            {rows.length === 0 ? (
              <EmptyState message={buildFilteredEmptyMessage(filters.filters)} />
            ) : (
              <>
                {/* El aviso va arriba de la tabla y no reemplaza nada: el orden ya volvió al que
                    estaba, así que lo que hay que contar es que el guardado no quedó, con la tabla
                    todavía a la vista. */}
                {reorder.error !== null && (
                  <div
                    role="alert"
                    className="mb-3 flex items-start justify-between gap-3 rounded border border-[var(--divider)] bg-[var(--accent-100)] px-3 py-2"
                  >
                    <p className="text-[12px] text-[var(--text)]">
                      No se pudo guardar el orden: {reorder.error.message}. La tabla volvió al orden
                      anterior.
                    </p>
                    <button
                      type="button"
                      onClick={reorder.dismissError}
                      className="shrink-0 text-[12px] font-medium text-[var(--accent-700)] hover:underline"
                    >
                      Entendido
                    </button>
                  </div>
                )}

                {/* Con el catálogo recortado por un filtro, mover una fila no describe un orden
                    completo. */}
                {canWrite && (
                  <p className="mb-2 text-[12px] text-[var(--neutral-700)]">
                    {filters.hasFilters
                      ? "Para cambiar el orden, volvé a Activas y borrá la búsqueda."
                      : "El orden y los colores son los de la grilla de Programación."}
                  </p>
                )}

                <ActivitiesTable
                  rows={rows}
                  agentCounts={agentCounts}
                  countsLoading={agentsState.status === "loading"}
                  countsFailed={agentsState.status === "error"}
                  {...(canWrite
                    ? { onEdit: setEditing, onToggleStatus: setTogglingStatus }
                    : {})}
                  {...(canReorder
                    ? {
                        onMove: reorder.move,
                        onDropOn: reorder.moveTo,
                        isReordering: reorder.isSubmitting,
                      }
                    : {})}
                />
              </>
            )}
          </>
        )}
      </div>

      {/* El formulario se monta recién al abrirse —`Modal` no renderiza nada cerrado—, así que cada
          alta arranca vacía y cada edición precargada con la actividad de su fila, sin tener que
          limpiar ni recargar nada a mano. */}
      <OpsModal isOpen={isCreateOpen || editing !== null} onClose={closeForm}>
        <ActivityForm
          campaignId={campaign.id}
          campaignName={campaign.name}
          siblings={activities}
          {...(editing === null ? {} : { activity: editing })}
          onSaved={handleSaved}
          onCancel={closeForm}
        />
      </OpsModal>

      {/* Modal propio, y no un paso del formulario: el cambio de estado se pide desde la fila y no
          arrastra nada de lo que se haya tipeado en una edición. */}
      <OpsModal isOpen={togglingStatus !== null} onClose={() => setTogglingStatus(null)}>
        {togglingStatus !== null && (
          <ActivityStatusConfirmation
            campaignId={campaign.id}
            activity={togglingStatus}
            // `null` mientras el maestro viaja o si falló: un cero ahí diría "ningún agente la tiene
            // habilitada", que es una afirmación que todavía no se puede hacer. Mismo criterio que
            // la columna de la tabla.
            enabledAgents={
              agentsState.status === "loading" || agentsState.status === "error"
                ? null
                : (agentCounts[togglingStatus.id] ?? 0)
            }
            onToggled={handleToggled}
            onCancel={() => setTogglingStatus(null)}
          />
        )}
      </OpsModal>

      {/* Modal propio: copiar un catálogo entero no es un alta ni una edición de fila, y arrastra su
          propia lectura del origen. */}
      <OpsModal isOpen={isCloneOpen} onClose={onCloseClone}>
        {isCloneOpen && (
          <ActivityCloneDialog
            campaign={campaign}
            activities={activities}
            campaigns={campaigns}
            onApplied={handleApplied}
            onClose={onCloseClone}
          />
        )}
      </OpsModal>

      {toast.message !== null && <OpsToast message={toast.message} />}
    </>
  );
}

/**
 * El catálogo de estados de programación no operativos (T-027).
 *
 * **No recibe campaña y va en su propia pestaña**, a diferencia de
 * `ActivitiesPanel`: `GET /estados-programacion` no toma campaña y el índice único del backend no
 * tiene campo de alcance, así que este catálogo es del módulo entero. Sin campaña activa las
 * actividades no se pueden consultar, pero los estados sí.
 *
 * Vive en esta pantalla porque BL-03 es "Actividades, estados y franjas por campaña": son el mismo
 * maestro visto desde dos lados, y el estado de ausencia sale en la misma paleta de la grilla que la
 * actividad. Por eso también reusa el permiso de `actividades`: no hay sub-pestaña propia de la que
 * colgar una fila nueva de la matriz de T-008.
 */
function AbsenceStatusesPanel({
  isCreateOpen,
  onCloseCreate,
  canWrite,
}: {
  isCreateOpen: boolean;
  onCloseCreate: () => void;
  canWrite: boolean;
}) {
  const { statuses, isLoading, error, reload } = useAbsenceStatuses();
  const toast = useToast();
  // El estado que se está editando, o `null` cuando el modal está dando de alta. Es el mismo
  // formulario: lo que cambia es si arranca precargado.
  const [editing, setEditing] = useState<AbsenceStatus | null>(null);
  // El estado cuyo cambio de disponibilidad espera confirmación, o `null` si no hay ninguno.
  const [togglingStatus, setTogglingStatus] = useState<AbsenceStatus | null>(null);

  // No se ordena en cliente: `GET /estados-programacion` ya los devuelve por nombre
  // (`models/ops_catalog.py:83`). No hay filtros tampoco: el catálogo son los siete que siembra el
  // backend más los que se agreguen, y una tabla de ese tamaño se lee entera.
  const isEmpty = !isLoading && error === null && statuses.length === 0;

  function closeForm() {
    onCloseCreate();
    setEditing(null);
  }

  function handleSaved(status: AbsenceStatus) {
    const wasEditing = editing !== null;
    closeForm();
    // Vuelve a pedir el catálogo, que es lo que hace que el cambio aparezca sin recargar la página.
    reload();
    toast.show(
      wasEditing
        ? `Se guardaron los cambios de ${status.name}`
        : `${status.name} se agregó al catálogo de estados`,
    );
  }

  function handleToggled(status: AbsenceStatus) {
    setTogglingStatus(null);
    reload();
    toast.show(
      status.is_enabled
        ? `${status.name} vuelve a ofrecerse al programar`
        : `${status.name} ya no se ofrece al programar`,
    );
  }

  return (
    <>
      <p className="text-[12px] text-[var(--neutral-700)]">
        Valen para todas las campañas y no cuentan en la cobertura.
      </p>

      <div>
        {isLoading && <OpsSkeleton rows={4} label="Cargando estados de programación…" />}

        {error !== null && <ErrorState message={error.message} onRetry={reload} />}

        {isEmpty && (
          <EmptyState message="Todavía no hay estados de programación configurados." />
        )}

        {!isLoading && error === null && statuses.length > 0 && (
          <AbsenceStatusesTable
            rows={statuses}
            {...(canWrite ? { onEdit: setEditing, onToggleStatus: setTogglingStatus } : {})}
          />
        )}
      </div>

      {/* Mismo recurso que en actividades: `Modal` no renderiza nada cerrado, así que cada alta
          arranca vacía y cada edición precargada, sin limpiar nada a mano. */}
      <OpsModal isOpen={isCreateOpen || editing !== null} onClose={closeForm}>
        <AbsenceStatusForm
          siblings={statuses}
          {...(editing === null ? {} : { status: editing })}
          onSaved={handleSaved}
          onCancel={closeForm}
        />
      </OpsModal>

      <OpsModal isOpen={togglingStatus !== null} onClose={() => setTogglingStatus(null)}>
        {togglingStatus !== null && (
          <AbsenceStatusConfirmation
            status={togglingStatus}
            onToggled={handleToggled}
            onCancel={() => setTogglingStatus(null)}
          />
        )}
      </OpsModal>

      {toast.message !== null && <OpsToast message={toast.message} />}
    </>
  );
}

export function ActividadesView() {
  const section = opsSectionByKey("actividades");
  const { state: campaignsState, campaign, campaigns } = useOpsCampaign();
  const filters = useActivitiesFilters();
  const { canWrite } = useOpsPermissions();
  const [tab, setTab] = useState<CatalogTab>("activities");
  const [isCreateOpen, setCreateOpen] = useState(false);
  const [isCloneOpen, setCloneOpen] = useState(false);

  // El líder consulta el catálogo pero no lo configura (matriz de T-008): sin permiso de escritura
  // no hay botón, igual que no hay endpoint que le conteste. Sin campaña resuelta tampoco: la
  // actividad se crea en una campaña, y sin catálogo no hay ninguna donde ponerla.
  const canCreate = canWrite("actividades") && (tab === "statuses" || campaign !== null);

  return (
    <div className="flex flex-col gap-3">
      <OpsPageHeader
        section={section}
        action={
          <div className="flex flex-1 flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <CatalogTabs current={tab} onChange={setTab} />
            {canCreate && (
              <div className="flex items-center gap-2">
                {tab === "activities" && (
                  <Button variant="secondary" onClick={() => setCloneOpen(true)}>
                    Copiar catálogo
                  </Button>
                )}
                <Button onClick={() => setCreateOpen(true)}>
                  {tab === "activities" ? "Nueva actividad" : "Nuevo estado"}
                </Button>
              </div>
            )}
          </div>
        }
      />

      {/* Sin campaña activa no hay catálogo que consultar. El error de la lectura de campañas no se
          repite acá: lo muestra el selector de la cabecera, con su reintento, que es de quien es esa
          lectura (mismo criterio que el maestro de agentes). */}
      {tab === "statuses" ? (
        <AbsenceStatusesPanel
          isCreateOpen={isCreateOpen}
          onCloseCreate={() => setCreateOpen(false)}
          canWrite={canWrite("actividades")}
        />
      ) : campaign === null ? (
        (campaignsState.status === "loading" || campaignsState.status === "empty") && (
          <div>
            {campaignsState.status === "loading" ? (
              <OpsSkeleton rows={1} label="Cargando campañas…" />
            ) : (
              <EmptyState message="Todavía no hay campañas habilitadas. Las actividades se configuran por campaña." />
            )}
          </div>
        )
      ) : (
        <ActivitiesPanel
          campaign={campaign}
          campaigns={campaigns}
          filters={filters}
          isCreateOpen={isCreateOpen}
          onCloseCreate={() => setCreateOpen(false)}
          isCloneOpen={isCloneOpen}
          onOpenClone={() => setCloneOpen(true)}
          onCloseClone={() => setCloneOpen(false)}
          canWrite={canWrite("actividades")}
        />
      )}
    </div>
  );
}
