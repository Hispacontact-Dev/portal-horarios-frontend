"use client";

import Link from "next/link";
import { useMemo } from "react";

import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Toast } from "@/components/ui/Toast";
import { useToast } from "@/lib/hooks/useToast";

import { OpsPageHeader } from "../components/layout/OpsPageHeader";
import { OpsSkeleton } from "../components/shared/OpsSkeleton";
import { WeekSelector } from "../components/shared/WeekSelector";
import { ShiftMatrixTable } from "../components/shifts/ShiftMatrixTable";
import { useOpsPermissions } from "../hooks/useOpsPermissions";
import { useShiftMatrix } from "../hooks/useShiftMatrix";
import { useShiftTemplates } from "../hooks/useShiftTemplates";
import { useWeekNavigation } from "../hooks/useWeekNavigation";
import { useOpsCampaign } from "../store/OpsCampaignProvider";
import type { IsoDate } from "../types/primitives";
import type { ShiftTemplate } from "../types/shift";
import { formatOpsDayLabel } from "../utils/format";
import { opsSectionByKey } from "../utils/sections";
import { sortShiftTemplatesByName } from "../utils/shiftTemplatesFilters";

/**
 * La matriz semanal de turnos: ver la semana completa y corregir el turno de un día (T-038).
 *
 * Cuelga de Turnos (`/operacion/turnos/matriz`) y no es una sub-pestaña propia: trabaja sobre la
 * misma biblioteca, con el mismo permiso, y el menú la marca igual porque la ruta empieza con el
 * prefijo de la sección.
 *
 * **Sí exige campaña**, al revés que la biblioteca: `GET /programacion` la pide (sin campaña no hay
 * rango operativo ni agentes), así que sin una elegida no hay matriz que armar.
 *
 * Lo que esta pantalla **no** hace: generar la grilla cuando cambia un turno (T-039), elegir varias
 * celdas a la vez (T-056) ni mover los bordes de la jornada o los descansos (T-062). Y no distingue
 * los turnos personalizados de los de la biblioteca, porque el contrato no manda de qué plantilla
 * salió cada jornada (ver `utils/shiftMatrix.ts`).
 */
const WEEK_RANGE = 8;

const NOTICE_CLASS =
  "border border-[var(--divider)] bg-[var(--accent-100)] px-3 py-2 text-[12px] text-[var(--text)]";
const MUTED_CLASS = "text-[12px] text-[var(--neutral-700)]";

interface MatrixPanelProps {
  campaignId: string;
  weekStart: string;
  /** El rol puede configurar turnos (matriz de T-008). Sin esto, la matriz es de solo lectura. */
  canWrite: boolean;
}

/**
 * El panel que de verdad pide los datos.
 *
 * Se monta recién con campaña y semana resueltas: así los hooks nunca arrancan con una clave a medio
 * armar, que es lo que haría una petición con `campaign_id` vacío. Mismo recurso que `WeekPanel` en
 * la pantalla de programación.
 */
function MatrixPanel({ campaignId, weekStart, canWrite }: MatrixPanelProps) {
  const matrix = useShiftMatrix(campaignId, weekStart);
  const {
    templates,
    isLoading: templatesLoading,
    error: templatesError,
  } = useShiftTemplates();
  const toast = useToast();

  // Solo las activas: una plantilla retirada "deja de ofrecerse para asignar" (C-11).
  const options = useMemo(
    () => sortShiftTemplatesByName(templates.filter((it) => it.is_enabled)),
    [templates],
  );

  const isPublished = matrix.weekState === "published";
  const restsFailed = matrix.restsError !== null;
  // Sin turnos activos no hay nada que elegir: la celda no se ofrece en vez de abrir una lista vacía.
  const canEditCells = canWrite && !isPublished && options.length > 0;

  async function handleAssign(agentId: string, date: IsoDate, template: ShiftTemplate) {
    const saved = await matrix.assignCell(agentId, date, template);
    if (saved) {
      toast.show(`${template.name} quedó asignado el ${formatOpsDayLabel(date)}`);
    }
  }

  // Se nombra acá en vez de armarlo dentro del JSX: la prop viaja o no viaja según `canEditCells`,
  // y `exactOptionalPropertyTypes` no acepta pasarla en `undefined`.
  const onAssign = (agentId: string, date: IsoDate, template: ShiftTemplate) =>
    void handleAssign(agentId, date, template);

  if (matrix.isLoading) return <OpsSkeleton rows={8} label="Cargando la matriz de turnos…" />;

  if (matrix.error !== null) {
    return <ErrorState message={matrix.error.message} onRetry={matrix.reload} />;
  }

  if (matrix.matrix === null) {
    return <EmptyState message="Todavía no hay semana cargada." />;
  }

  const { matrix: data } = matrix;

  return (
    <div className="flex flex-col gap-3">
      <header className="flex flex-col gap-1">
        <h2 className="font-heading text-[15px] font-semibold uppercase tracking-[.04em]">
          Turnos de la semana
        </h2>
        {data.rows.length > 0 && (
          <p className={MUTED_CLASS}>
            {data.rows.length === 1 ? "1 agente activo" : `${data.rows.length} agentes activos`}
            {data.missingDays === 0
              ? " · todos los días tienen turno"
              : ` · ${restsFailed ? "hasta " : ""}${
                  data.missingDays === 1 ? "1 día sin turno" : `${data.missingDays} días sin turno`
                }, en ${data.agentsWithGaps === 1 ? "1 agente" : `${data.agentsWithGaps} agentes`}`}
            .
            {/* La promesa solo se puede sostener con los descansos leídos: sin ellos, el conteo los
                incluye y decir que no cuentan sería afirmar lo contrario de lo que se ve. */}
            {restsFailed
              ? " El conteo incluye los días de descanso, porque no se pudieron leer."
              : " Los días de descanso no cuentan como días sin turno."}
          </p>
        )}
        {/* El límite del contrato, dicho donde se nota: `GET /programacion` manda la jornada sin
            decir de qué plantilla salió, así que la matriz no puede marcar los personalizados. */}
        <p className={MUTED_CLASS}>
          La matriz muestra la jornada de cada día, pero no puede distinguir si salió de la biblioteca
          o se cargó a mano: la programación no informa de qué turno viene. Corregir una celda
          reemplaza la jornada que ese día tenga, sea cual sea.
        </p>
      </header>

      {isPublished && (
        <p className={NOTICE_CLASS} role="status">
          Esta semana está publicada: se puede mirar, pero no corregir desde acá.
        </p>
      )}

      {matrix.restsError !== null && (
        <p className={NOTICE_CLASS} role="status">
          No se pudieron leer los descansos de la semana, así que un día de descanso se ve como un día
          sin turno. {matrix.restsError.message}
        </p>
      )}

      {canWrite && !isPublished && templatesError !== null && (
        <p className={NOTICE_CLASS} role="status">
          No se pudo leer la biblioteca de turnos, así que las celdas no ofrecen ninguno.{" "}
          {templatesError.message}
        </p>
      )}

      {/* `templatesLoading` incluido: mientras la biblioteca viaja, `options` está vacío y este
          aviso diría que no hay turnos activos sin haberlos pedido todavía. */}
      {canWrite &&
        !isPublished &&
        !templatesLoading &&
        templatesError === null &&
        options.length === 0 && (
          <p className={NOTICE_CLASS} role="status">
            No hay turnos activos en la biblioteca: no hay ninguno para asignar.
          </p>
        )}

      {/* El salteo no es un error de red: el servidor contestó que no escribió ese día y por qué. */}
      {matrix.assignSkippedReason !== null && (
        <p className={NOTICE_CLASS} role="alert">
          El turno de ese día no quedó asignado: {matrix.assignSkippedReason}.
        </p>
      )}

      {matrix.assignError !== null && (
        <p className={NOTICE_CLASS} role="alert">
          No se pudo guardar el turno: {matrix.assignError.message}
        </p>
      )}

      {data.rows.length === 0 ? (
        <EmptyState message="La campaña no tiene agentes activos en esta semana." />
      ) : (
        // Ocho columnas no entran a ancho de laptop: la tabla se desplaza en vez de desbordar el
        // panel. Mismo recurso que el maestro de agentes y la biblioteca.
        <div className="overflow-x-auto">
          <ShiftMatrixTable
            matrix={data}
            templates={options}
            isAssigning={matrix.isAssigning}
            {...(canEditCells ? { onAssign } : {})}
          />
        </div>
      )}

      {toast.message !== null && <Toast message={toast.message} />}
    </div>
  );
}

export function TurnosMatrizView() {
  const section = opsSectionByKey("turnos");
  const { campaign } = useOpsCampaign();
  const { canWrite } = useOpsPermissions();
  const week = useWeekNavigation({ range: WEEK_RANGE });

  return (
    <div className="flex flex-col gap-[22px]">
      <OpsPageHeader
        section={section}
        subsection="Matriz semanal"
        action={
          <Link
            href={section.path}
            className="text-[13px] font-medium text-[var(--accent-700)] hover:underline"
          >
            Volver a la biblioteca
          </Link>
        }
      />

      <section className="panel anim-up px-[22px] py-5" style={{ animationDelay: ".1s" }}>
        <WeekSelector navigation={week} />
      </section>

      <section className="panel anim-up px-[22px] py-5" style={{ animationDelay: ".15s" }}>
        {campaign === null ? (
          <EmptyState message="Elegí una campaña para ver su matriz de turnos." />
        ) : week.weekStart === null ? (
          <OpsSkeleton rows={8} label="Resolviendo la semana…" />
        ) : (
          <MatrixPanel
            campaignId={campaign.id}
            weekStart={week.weekStart}
            canWrite={canWrite("turnos")}
          />
        )}
      </section>
    </div>
  );
}
