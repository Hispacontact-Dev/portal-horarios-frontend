"use client";

import { useMemo, useState } from "react";

import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Modal } from "@/components/ui/Modal";
import { Toast } from "@/components/ui/Toast";
import { useToast } from "@/lib/hooks/useToast";

import { OpsPageHeader } from "../components/layout/OpsPageHeader";
import { OpsSkeleton } from "../components/shared/OpsSkeleton";
import { ShiftTemplateStatusConfirmation } from "../components/shifts/ShiftTemplateStatusConfirmation";
import { ShiftTemplatesFilters } from "../components/shifts/ShiftTemplatesFilters";
import { ShiftTemplatesTable } from "../components/shifts/ShiftTemplatesTable";
import { useOpsPermissions } from "../hooks/useOpsPermissions";
import { useShiftTemplates } from "../hooks/useShiftTemplates";
import {
  useShiftTemplatesFilters,
  type ShiftTemplatesFilters as ShiftTemplatesFiltersValues,
} from "../hooks/useShiftTemplatesFilters";
import type { ShiftTemplate } from "../types/shift";
import { opsSectionByKey } from "../utils/sections";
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
 * Lo que esta pantalla **no** hace, porque es de otra tarea abierta: crear un turno (T-032),
 * duplicarlo (T-034), editarlo con propagación controlada (T-035) y asignarlo (T-036 y T-037). Por
 * eso la fila ofrece una sola acción y la cabecera no tiene botón de alta: un "Nuevo turno" que no
 * lleva a ningún formulario promete algo que todavía no existe.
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
  const toast = useToast();
  // La plantilla cuyo cambio de disponibilidad espera confirmación, o `null` si no hay ninguna.
  const [togglingStatus, setTogglingStatus] = useState<ShiftTemplate | null>(null);

  // El líder consulta la biblioteca pero no la configura (matriz de T-008): sin permiso de escritura
  // la fila no ofrece acciones, igual que no hay endpoint que le conteste.
  const canToggle = canWrite("turnos");

  // Primero el filtro y después el orden: ordenar copia el arreglo, así que hacerlo sobre lo ya
  // recortado es menos trabajo y da el mismo resultado.
  const rows = useMemo(
    () => sortShiftTemplatesByName(filterShiftTemplates(templates, filters.clientFilters)),
    [templates, filters.clientFilters],
  );

  // La biblioteca llegó y no tiene ninguna plantilla configurada. No es lo mismo que el vacío por
  // filtros, y no se arregla limpiándolos.
  const emptyLibrary = !isLoading && error === null && templates.length === 0;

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
      <OpsPageHeader section={section} />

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
            partir de la entrada y la salida.
          </p>
        </header>

        {isLoading && <OpsSkeleton rows={6} label="Cargando turnos…" />}

        {error !== null && <ErrorState message={error.message} onRetry={reload} />}

        {emptyLibrary && (
          <EmptyState message="Todavía no hay turnos configurados en la biblioteca." />
        )}

        {!isLoading && error === null && templates.length > 0 && (
          <>
            {rows.length === 0 ? (
              <EmptyState message={buildFilteredEmptyMessage(filters.filters)} />
            ) : (
              <ShiftTemplatesTable
                rows={rows}
                {...(canToggle ? { onToggleStatus: setTogglingStatus } : {})}
              />
            )}
          </>
        )}
      </section>

      {/* `Modal` no renderiza nada cerrado, así que cada confirmación arranca limpia y sin el error
          de un intento anterior. */}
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
