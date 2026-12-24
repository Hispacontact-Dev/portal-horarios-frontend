"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Switch } from "@/components/ui/Switch";
import { Toast } from "@/components/ui/Toast";
import { useToast } from "@/lib/hooks/useToast";

import { OpsPageHeader } from "../components/layout/OpsPageHeader";
import { OpsSkeleton } from "../components/shared/OpsSkeleton";
import { WeekSelector } from "../components/shared/WeekSelector";
import { ShiftMatrixTable } from "../components/shifts/ShiftMatrixTable";
import { useAgents } from "../hooks/useAgents";
import { useOpsPermissions } from "../hooks/useOpsPermissions";
import { useShiftMatrix } from "../hooks/useShiftMatrix";
import { useShiftTemplates } from "../hooks/useShiftTemplates";
import { useWeekNavigation } from "../hooks/useWeekNavigation";
import { useOpsCampaign } from "../store/OpsCampaignProvider";
import type { IsoDate } from "../types/primitives";
import type { Agent } from "../types/agent";
import type { ShiftTemplate } from "../types/shift";
import { formatOpsDayLabel } from "../utils/format";
import { opsSectionByKey } from "../utils/sections";
import {
  buildHoursSummaries,
  countUnknownContracts,
  rowsWithHoursDifference,
} from "../utils/shiftHoursSummary";
import { matrixWithRows } from "../utils/shiftMatrix";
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

// Identidad estable para el maestro sin datos: un `[]` nuevo por render rehaceria el resumen de
// horas en cada pasada. Mismo recurso que `NO_TEMPLATES` en `useShiftTemplates`.
const NO_AGENTS: readonly Agent[] = [];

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
  // El maestro de la campaña: de acá salen las horas contratadas, que `GET /programacion` no manda
  // (sus filas traen `agent_id` y `full_name` y nada más). Solo los activos, que son los mismos que
  // la programación devuelve.
  const agents = useAgents({ campaignId, status: "active" });
  // Mostrar solo a quienes no coinciden con su contrato (T-041).
  const [onlyWithDifference, setOnlyWithDifference] = useState(false);

  // Solo las activas: una plantilla retirada "deja de ofrecerse para asignar" (C-11).
  const options = useMemo(
    () => sortShiftTemplatesByName(templates.filter((it) => it.is_enabled)),
    [templates],
  );

  // Lo último que se leyó del maestro, también mientras revalida: `useAsyncResource` conserva los
  // datos de la lectura anterior, y descartarlos haría que las columnas de contrato y diferencia
  // parpadearan a guiones en cada recarga.
  const agentsFailed = agents.state.status === "error";
  const agentList = agentsFailed ? NO_AGENTS : (agents.state.data ?? NO_AGENTS);
  /**
   * No se conoce ningún contrato: el maestro falló, o es la primera lectura y todavía viaja.
   *
   * Es lo que apaga el filtro, y no solo su interruptor: sin contratos, "solo agentes con diferencia"
   * no recortaría a los que se apartan sino a nadie, y la pantalla terminaría diciendo que ninguno
   * se aparta cuando lo que pasa es que no se sabe.
   */
  const contractsUnknown = agentsFailed || agents.state.data === null;

  const summaries = useMemo(
    () => (matrix.matrix === null ? {} : buildHoursSummaries(matrix.matrix, agentList)),
    [matrix.matrix, agentList],
  );

  // Cuántos agentes de la semana tienen diferencia, antes de recortar nada: es el número que el
  // interruptor promete y tiene que seguir siendo el mismo con el filtro puesto.
  const differenceCount = useMemo(
    () => (matrix.matrix === null ? 0 : rowsWithHoursDifference(matrix.matrix, summaries).length),
    [matrix.matrix, summaries],
  );

  const unknownContracts = useMemo(() => countUnknownContracts(summaries), [summaries]);

  // El filtro solo está en pie si hay contratos con que comparar: puesto y sin contratos, recortaría
  // la tabla a cero filas y diría que nadie se aparta.
  const filterActive = onlyWithDifference && !contractsUnknown;

  // Con el filtro puesto, los conteos de la cabecera se rehacen sobre las filas visibles: contar
  // huecos de agentes que no están en pantalla sería mentir con un número.
  const visibleMatrix = useMemo(() => {
    if (matrix.matrix === null) return null;
    if (!filterActive) return matrix.matrix;
    return matrixWithRows(matrix.matrix, rowsWithHoursDifference(matrix.matrix, summaries));
  }, [matrix.matrix, summaries, filterActive]);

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

  if (visibleMatrix === null) {
    return <EmptyState message="Todavía no hay semana cargada." />;
  }

  const data = visibleMatrix;

  return (
    <div className="flex flex-col gap-3">
      <header className="flex flex-col gap-1">
        <h2 className="font-heading text-[15px] font-semibold uppercase tracking-[.04em]">
          Turnos de la semana
        </h2>
        {data.rows.length > 0 && (
          <p className={MUTED_CLASS}>
            {/* Con el filtro puesto, las filas no son "los agentes activos" sino los que se apartan
                del contrato, y los conteos de abajo son de esas filas. */}
            {filterActive
              ? `${data.rows.length === 1 ? "1 agente" : `${data.rows.length} agentes`} con diferencia`
              : `${data.rows.length === 1 ? "1 agente activo" : `${data.rows.length} agentes activos`}`}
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
        {/* El texto va como hermano del `Switch` y repite su `label`, que es como el chasis arma
            este control: el botón lleva el nombre accesible y el `span` lo hace visible. */}
        <div className="mt-1 flex flex-wrap items-center gap-2.5">
          <Switch
            checked={filterActive}
            label="Solo agentes con diferencia"
            disabled={contractsUnknown}
            onChange={() => setOnlyWithDifference((it) => !it)}
          />
          <span className="text-[13px] text-[var(--neutral-700)]">
            Solo agentes con diferencia
          </span>
          {/* Lo que el conteo puede afirmar y nada más: sin contratos no es que ninguno se aparte,
              es que no se sabe, y con algunos sin contrato conocido el cero tampoco es "todos al
              día". `role="status"` porque pasa de "leyendo" a una cifra sin que nadie lo pida. */}
          <span className={MUTED_CLASS} role="status">
            {agentsFailed
              ? "· no se pudo leer lo contratado"
              : contractsUnknown
                ? "· leyendo las horas contratadas…"
                : `· ${
                    differenceCount === 0
                      ? "ninguno se aparta de lo contratado"
                      : `${differenceCount === 1 ? "1 agente se aparta" : `${differenceCount} agentes se apartan`} de lo contratado`
                  }${
                    unknownContracts === 0
                      ? ""
                      : ` (${unknownContracts === 1 ? "1 agente" : `${unknownContracts} agentes`} sin contrato conocido)`
                  }`}
          </span>
        </div>

        {/* El límite del contrato, dicho donde se nota: `GET /programacion` manda la jornada sin
            decir de qué plantilla salió, así que la matriz no puede marcar los personalizados. */}
        <p className={MUTED_CLASS}>
          La matriz muestra la jornada de cada día, pero no puede distinguir si salió de la biblioteca
          o se cargó a mano: la programación no informa de qué turno viene. Corregir una celda
          reemplaza la jornada que ese día tenga, sea cual sea.
        </p>
        {/* De qué horas se habla, dicho una vez: son las de la jornada asignada y no las de las
            actividades programadas, que son otro número y las cuenta la grilla (T-065). */}
        <p className={MUTED_CLASS}>
          Las horas son las de la jornada asignada —entrada a salida, sin descontar break ni
          almuerzo— y se comparan contra las contratadas de la semana, que son semanales: el día
          muestra su jornada y no se compara con nada.
        </p>
      </header>

      {isPublished && (
        <p className={NOTICE_CLASS} role="status">
          Esta semana está publicada: se puede mirar, pero no corregir desde acá.
        </p>
      )}

      {agents.state.status === "error" && (
        <p className={NOTICE_CLASS} role="status">
          No se pudo leer el maestro de agentes, así que las horas contratadas y la diferencia quedan
          sin mostrar. {agents.state.error.message}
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
        <EmptyState
          message={
            matrix.matrix !== null && matrix.matrix.rows.length === 0
              ? "La campaña no tiene agentes activos en esta semana."
              : "Ningún agente se aparta de sus horas contratadas esta semana."
          }
        />
      ) : (
        // Doce columnas no entran a ancho de laptop: la tabla se desplaza en vez de desbordar el
        // panel. Mismo recurso que el maestro de agentes y la biblioteca.
        <div className="overflow-x-auto">
          <ShiftMatrixTable
            matrix={data}
            summaries={summaries}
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
