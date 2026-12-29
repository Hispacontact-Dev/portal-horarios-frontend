"use client";

import { useMemo, useState } from "react";

import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Modal } from "@/components/ui/Modal";
import { Toast } from "@/components/ui/Toast";
import { useToast } from "@/lib/hooks/useToast";

import { OpsPageHeader } from "../components/layout/OpsPageHeader";
import { OpsSkeleton } from "../components/shared/OpsSkeleton";
import { ShiftTemplateForm } from "../components/shifts/ShiftTemplateForm";
import { ShiftTemplateStatusConfirmation } from "../components/shifts/ShiftTemplateStatusConfirmation";
import { ShiftTemplatesFilters } from "../components/shifts/ShiftTemplatesFilters";
import { ShiftTemplatesTable } from "../components/shifts/ShiftTemplatesTable";
import { useOpsPermissions } from "../hooks/useOpsPermissions";
import { useShiftTemplates } from "../hooks/useShiftTemplates";
import {
  useShiftTemplatesFilters,
  type ShiftTemplatesFilters as ShiftTemplatesFiltersValues,
} from "../hooks/useShiftTemplatesFilters";
import { useOpsCampaign } from "../store/OpsCampaignProvider";
import type { ShiftTemplate } from "../types/shift";
import { opsSectionByKey } from "../utils/sections";
import type { OperatingRange } from "../utils/shiftTemplateForm";
import {
  filterShiftTemplates,
  sortShiftTemplatesByName,
  type ShiftTemplateStatusFilter,
} from "../utils/shiftTemplatesFilters";

/**
 * La biblioteca de turnos: ver las plantillas configuradas y sacarlas de circulación (T-031).
 *
 * **No recibe campaña y no la exige**, a diferencia del catálogo de actividades: `GET /turnos` no
 * toma campaña y la plantilla no tiene `campaign_id`, así que la biblioteca es del módulo entero.
 * Se puede consultar aunque todavía no haya ninguna campaña habilitada. Mismo criterio que el
 * catálogo de estados de programación.
 *
 * El alta es T-032 y entra por el botón de la cabecera; duplicar un turno (T-034) entra por la fila
 * y reusa ese mismo formulario, precargado. Lo que esta pantalla **no** hace, porque es de otra tarea
 * abierta: editar un turno con propagación controlada (T-035) y asignarlo (T-037, la masiva; la
 * individual vive en el maestro de agentes).
 */

// El adjetivo en singular, que es como entra en el copy del vacío. Las etiquetas del control están
// en plural —"Activas", porque rotulan una lista— y pegarlas acá daría "ningún turno activas".
const STATUS_ADJECTIVE: Record<ShiftTemplateStatusFilter, string> = {
  enabled: "turno activo",
  disabled: "turno inactivo",
  all: "turno",
};

/**
 * El copy del vacío cuando la biblioteca tiene turnos pero los filtros no dejaron ninguno.
 *
 * Es un vacío distinto del de la biblioteca sin turnos, y el único que se arregla con el botón de
 * limpiar: por eso lo nombra con el filtro que viajó.
 */
function buildFilteredEmptyMessage(filters: ShiftTemplatesFiltersValues): string {
  const subject = STATUS_ADJECTIVE[filters.status];
  if (filters.query === "") return `Ningún ${subject} en la biblioteca.`;
  return `Ningún ${subject} coincide con "${filters.query}".`;
}

export function TurnosView() {
  const section = opsSectionByKey("turnos");
  const { templates, isLoading, error, reload } = useShiftTemplates();
  const filters = useShiftTemplatesFilters();
  const { canWrite } = useOpsPermissions();
  const { campaign } = useOpsCampaign();
  const toast = useToast();
  // La plantilla cuyo cambio de disponibilidad espera confirmación, o `null` si no hay ninguna.
  const [togglingStatus, setTogglingStatus] = useState<ShiftTemplate | null>(null);
  const [isCreateOpen, setCreateOpen] = useState(false);
  // La plantilla que se está duplicando (T-034), o `null`. Es el mismo formulario del alta: lo que
  // cambia es con qué valores arranca.
  const [duplicating, setDuplicating] = useState<ShiftTemplate | null>(null);

  // El líder consulta la biblioteca pero no la configura (matriz de T-008): sin permiso de escritura
  // la fila no ofrece acciones, igual que no hay endpoint que le conteste.
  const canToggle = canWrite("turnos");

  // El horario operativo de la campaña que se está mirando, solo para el aviso del formulario. **No
  // condiciona el alta**: la plantilla no tiene `campaign_id`, así que sin campaña resuelta el turno
  // se crea igual —al revés que una actividad, que sin campaña no tendría dónde ir.
  const operatingRange = useMemo<OperatingRange | null>(
    () =>
      campaign === null
        ? null
        : {
            campaignName: campaign.name,
            operatingStart: campaign.operating_start,
            operatingEnd: campaign.operating_end,
          },
    [campaign],
  );

  // Primero el filtro y después el orden: ordenar copia el arreglo, así que hacerlo sobre lo ya
  // recortado es menos trabajo y da el mismo resultado.
  const rows = useMemo(
    () => sortShiftTemplatesByName(filterShiftTemplates(templates, filters.clientFilters)),
    [templates, filters.clientFilters],
  );

  // La biblioteca llegó y no tiene ninguna plantilla configurada. No es lo mismo que el vacío por
  // filtros, y no se arregla limpiándolos.
  const emptyLibrary = !isLoading && error === null && templates.length === 0;

  function handleSaved(template: ShiftTemplate) {
    // De qué venía el formulario, antes de cerrarlo: el aviso lo nombra, porque duplicar y dar de
    // alta terminan los dos en un turno nuevo y quien duplicó quiere saber que la copia entró.
    const sourceName = duplicating?.name ?? null;
    setCreateOpen(false);
    setDuplicating(null);
    // Vuelve a pedir la biblioteca, que es lo que hace que el turno nuevo aparezca sin recargar.
    reload();

    // Nace activo, así que con el filtro en "Inactivas" la tabla no lo va a mostrar aunque se haya
    // creado bien. Se avisa en vez de dejar a alguien buscándolo. Mismo criterio que el alta de una
    // actividad.
    if (filters.filters.status === "disabled") {
      toast.show(`${template.name} se creó y está activo: no aparece con el estado "Inactivas"`);
      return;
    }

    toast.show(
      sourceName === null
        ? `${template.name} se agregó a la biblioteca`
        : `${template.name} se creó como copia de ${sourceName}`,
    );
  }

  function handleToggled(template: ShiftTemplate) {
    setTogglingStatus(null);
    // Vuelve a pedir la biblioteca, que es lo que hace que el cambio aparezca sin recargar la
    // página.
    reload();
    toast.show(
      template.is_enabled
        ? `${template.name} vuelve a ofrecerse al asignar turnos`
        : `${template.name} ya no se ofrece al asignar turnos`,
    );
  }

  return (
    <div className="flex flex-col gap-[22px]">
      <OpsPageHeader
        section={section}
        action={
          canToggle ? <Button onClick={() => setCreateOpen(true)}>Nuevo turno</Button> : undefined
        }
      />

      <section className="panel anim-up px-[22px] py-5" style={{ animationDelay: ".1s" }}>
        <ShiftTemplatesFilters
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
            Turnos configurados
          </h2>
          {/* El alcance, dicho una vez para todas las filas: es constante, no una propiedad que cada
              plantilla pueda tener distinta. Y es lo que explica por qué no hay filtro de campaña. */}
          <p className="text-[12px] text-[var(--neutral-700)]">
            Los turnos son reutilizables y valen para todas las campañas. La duración se calcula a
            partir de la entrada y la salida, y la columna de agentes cuenta a quiénes lo tienen
            asignado de hoy en adelante.
          </p>
        </header>

        {isLoading && <OpsSkeleton rows={6} label="Cargando turnos…" />}

        {error !== null && <ErrorState message={error.message} onRetry={reload} />}

        {emptyLibrary && (
          <div className="flex flex-col items-center gap-3">
            <EmptyState message="Todavía no hay turnos configurados en la biblioteca." />
            {/* El vacío es donde se descubre que falta el primer turno, así que el clic va acá
                además de en la cabecera. */}
            {canToggle && <Button onClick={() => setCreateOpen(true)}>Crear el primer turno</Button>}
          </div>
        )}

        {!isLoading && error === null && templates.length > 0 && (
          <>
            {rows.length === 0 ? (
              <EmptyState message={buildFilteredEmptyMessage(filters.filters)} />
            ) : (
              // Con ocho columnas la tabla ya no entra a ancho de laptop, así que se desplaza en vez
              // de desbordar el panel. Mismo recurso que el maestro de agentes.
              <div className="overflow-x-auto">
                <ShiftTemplatesTable
                  rows={rows}
                  {...(canToggle
                    ? { onToggleStatus: setTogglingStatus, onDuplicate: setDuplicating }
                    : {})}
                />
              </div>
            )}
          </>
        )}
      </section>

      {/* El formulario se monta recién al abrirse —`Modal` no renderiza nada cerrado—, así que cada
          alta arranca vacía sin tener que limpiar nada a mano. */}
      <Modal
        isOpen={isCreateOpen || duplicating !== null}
        onClose={() => {
          setCreateOpen(false);
          setDuplicating(null);
        }}
      >
        {(isCreateOpen || duplicating !== null) && (
          <ShiftTemplateForm
            siblings={templates}
            operatingRange={operatingRange}
            onSaved={handleSaved}
            onCancel={() => {
              setCreateOpen(false);
              setDuplicating(null);
            }}
            {...(duplicating === null ? {} : { source: duplicating })}
          />
        )}
      </Modal>

      {/* Modal propio, y no un paso del formulario: el cambio de disponibilidad se pide desde la
          fila y no arrastra nada de lo que se haya tipeado en un alta. */}
      <Modal isOpen={togglingStatus !== null} onClose={() => setTogglingStatus(null)}>
        {togglingStatus !== null && (
          <ShiftTemplateStatusConfirmation
            template={togglingStatus}
            onToggled={handleToggled}
            onCancel={() => setTogglingStatus(null)}
          />
        )}
      </Modal>

      {toast.message !== null && <Toast message={toast.message} />}
    </div>
  );
}
