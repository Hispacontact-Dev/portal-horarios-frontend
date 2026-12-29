"use client";

import { useMemo, useState } from "react";

import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Modal } from "@/components/ui/Modal";
import { Toast } from "@/components/ui/Toast";
import { useToast } from "@/lib/hooks/useToast";

import { ActivitiesFilters } from "../components/activities/ActivitiesFilters";
import { ActivitiesTable } from "../components/activities/ActivitiesTable";
import { ActivityForm } from "../components/activities/ActivityForm";
import { ActivityStatusConfirmation } from "../components/activities/ActivityStatusConfirmation";
import { OpsPageHeader } from "../components/layout/OpsPageHeader";
import { OpsSkeleton } from "../components/shared/OpsSkeleton";
import { useActivitiesFilters, type ActivitiesFiltersState } from "../hooks/useActivitiesFilters";
import { useAgents } from "../hooks/useAgents";
import { useCampaignActivities } from "../hooks/useCampaignActivities";
import { useOpsPermissions } from "../hooks/useOpsPermissions";
import { useOpsCampaign } from "../store/OpsCampaignProvider";
import type { Activity } from "../types/activity";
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
 * El catálogo de actividades de la campaña activa: consultarlo (T-023) y mantenerlo (T-024).
 *
 * El selector de color es T-025 y el orden configurable T-026 —que es también quien tiene que traer
 * el campo de orden, porque hoy ni el contrato ni el backend lo tienen, así que esta tabla sale
 * alfabética y sin columna de orden.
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
  /** El alta está abierta. La decide la vista, que es donde vive el botón. */
  isCreateOpen: boolean;
  onCloseCreate: () => void;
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
  filters,
  isCreateOpen,
  onCloseCreate,
  canWrite,
}: ActivitiesPanelProps) {
  const { activities, isLoading, error, reload } = useCampaignActivities(campaign.id);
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

  // Primero el filtro y después el orden: ordenar copia el arreglo, así que hacerlo sobre lo ya
  // recortado es menos trabajo y da el mismo resultado.
  const rows = useMemo(
    () => sortActivitiesByName(filterActivities(activities, filters.clientFilters)),
    [activities, filters.clientFilters],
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
                {...(canWrite
                  ? { onEdit: setEditing, onToggleStatus: setTogglingStatus }
                  : {})}
              />
            )}
          </>
        )}
      </section>

      {/* El formulario se monta recién al abrirse —`Modal` no renderiza nada cerrado—, así que cada
          alta arranca vacía y cada edición precargada con la actividad de su fila, sin tener que
          limpiar ni recargar nada a mano. */}
      <Modal isOpen={isCreateOpen || editing !== null} onClose={closeForm}>
        <ActivityForm
          campaignId={campaign.id}
          campaignName={campaign.name}
          siblings={activities}
          {...(editing === null ? {} : { activity: editing })}
          onSaved={handleSaved}
          onCancel={closeForm}
        />
      </Modal>

      {/* Modal propio, y no un paso del formulario: el cambio de estado se pide desde la fila y no
          arrastra nada de lo que se haya tipeado en una edición. */}
      <Modal isOpen={togglingStatus !== null} onClose={() => setTogglingStatus(null)}>
        {togglingStatus !== null && (
          <ActivityStatusConfirmation
            campaignId={campaign.id}
            activity={togglingStatus}
            onToggled={handleToggled}
            onCancel={() => setTogglingStatus(null)}
          />
        )}
      </Modal>

      {toast.message !== null && <Toast message={toast.message} />}
    </>
  );
}

export function ActividadesView() {
  const section = opsSectionByKey("actividades");
  const { state: campaignsState, campaign } = useOpsCampaign();
  const filters = useActivitiesFilters();
  const { canWrite } = useOpsPermissions();
  const [isCreateOpen, setCreateOpen] = useState(false);

  // El líder consulta el catálogo pero no lo configura (matriz de T-008): sin permiso de escritura
  // no hay botón, igual que no hay endpoint que le conteste. Sin campaña resuelta tampoco: la
  // actividad se crea en una campaña, y sin catálogo no hay ninguna donde ponerla.
  const canCreate = canWrite("actividades") && campaign !== null;

  return (
    <div className="flex flex-col gap-[22px]">
      <OpsPageHeader
        section={section}
        action={
          canCreate ? (
            <Button onClick={() => setCreateOpen(true)}>Nueva actividad</Button>
          ) : undefined
        }
      />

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
        <ActivitiesPanel
          campaign={campaign}
          filters={filters}
          isCreateOpen={isCreateOpen}
          onCloseCreate={() => setCreateOpen(false)}
          canWrite={canWrite("actividades")}
        />
      )}
    </div>
  );
}
