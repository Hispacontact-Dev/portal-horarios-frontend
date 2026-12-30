"use client";

import { useCallback, useMemo, useState } from "react";

import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Modal } from "@/components/ui/Modal";
import { Toast } from "@/components/ui/Toast";
import { useToast } from "@/lib/hooks/useToast";

import { OpsPageHeader } from "../components/layout/OpsPageHeader";
import { RestBulkAssignmentForm } from "../components/rests/RestBulkAssignmentForm";
import { RestChangeDialog } from "../components/rests/RestChangeDialog";
import { RestDayPanel } from "../components/rests/RestDayPanel";
import { RestMatrixTable } from "../components/rests/RestMatrixTable";
import { RestWeekIssuesPanel } from "../components/rests/RestWeekIssuesPanel";
import { OpsSkeleton } from "../components/shared/OpsSkeleton";
import { WeekSelector } from "../components/shared/WeekSelector";
import { useAbsenceStatuses } from "../hooks/useAbsenceStatuses";
import { useAgents } from "../hooks/useAgents";
import { useOpsPermissions } from "../hooks/useOpsPermissions";
import { useRestAssignment } from "../hooks/useRestAssignment";
import { useWeekNavigation } from "../hooks/useWeekNavigation";
import { useWeekProgram } from "../hooks/useWeekProgram";
import { useWeekRests } from "../hooks/useWeekRests";
import { useOpsCampaign } from "../store/OpsCampaignProvider";
import type { AbsenceStatus } from "../types/absenceStatus";
import type { IsoDate } from "../types/primitives";
import type { WeekProgram } from "../types/program";
import { agentsLabel, agree } from "../utils/format";
import { buildRestMatrix, type RestMatrixRow } from "../utils/restMatrix";
import { buildRestWeekIssues } from "../utils/restWeekIssues";
import { opsSectionByKey } from "../utils/sections";

/**
 * La vista semanal de descansos: quién descansa cada día de la semana (T-042).
 *
 * **Sí exige campaña**, igual que la matriz de turnos: `GET /descansos` la pide, y el maestro del que
 * salen las filas también. Los dos filtros que pide el desglose son los que el módulo ya tiene —la
 * campaña en la cabecera del layout y la semana en el selector—, así que no estrena controles
 * propios: dos selectores de campaña en la misma pantalla serían dos verdades que se contradicen.
 *
 * **Asigna de a un agente-día** (T-043), tocando una celda libre, **o un día a varios agentes**
 * (T-044), desde su propio panel. **Mueve o quita** un descanso tocándolo (T-045). Arriba de la matriz,
 * **quién descansa cada día** con nombre y conteo (T-046) y las **validaciones** de la semana (T-049).
 * La rotación se hace al copiar una semana, en Programación (T-047).
 */
const WEEK_RANGE = 8;

const MUTED_CLASS = "text-[12px] text-[var(--neutral-700)]";
const NOTICE_CLASS =
  "border border-[var(--divider)] bg-[var(--accent-100)] px-3 py-2 text-[12px] text-[var(--text)]";

/** Lo que el panel de la asignación masiva necesita de la semana que se está mirando (T-044). */
interface RestBulkRequest {
  campaignId: string;
  weekStart: IsoDate;
  statuses: readonly AbsenceStatus[];
  /** Vuelve a leer la matriz de atrás. */
  reloadWeek: () => void;
}

/** El descanso que se está modificando, con la semana contra la que se valida (T-045). */
interface RestChangeRequest {
  week: WeekProgram;
  row: RestMatrixRow;
  date: IsoDate;
  reloadWeek: () => void;
}

interface RestsPanelProps {
  campaignId: string;
  weekStart: IsoDate;
  /** El rol puede programar descansos (matriz de T-008). Sin esto la matriz es de solo consulta. */
  canWrite: boolean;
  /**
   * Pide abrir la asignación masiva.
   *
   * La abre la vista y no este panel: la sección se anima con `transform`, y un `fixed` adentro se
   * ancla a la sección en vez de a la ventana.
   */
  onBulkAssign: (request: RestBulkRequest) => void;
  /** Pide abrir el panel para mover o quitar un descanso. Lo abre la vista, por lo mismo. */
  onModify: (request: RestChangeRequest) => void;
}

/**
 * El panel que de verdad pide los datos.
 *
 * Se monta recién con campaña y semana resueltas, así que los hooks nunca arrancan con una clave a
 * medio armar. Mismo recurso que `MatrixPanel` en la matriz de turnos.
 */
function RestsPanel({ campaignId, weekStart, canWrite, onBulkAssign, onModify }: RestsPanelProps) {
  const rests = useWeekRests(campaignId, weekStart);
  // El maestro de la campaña: de acá salen las filas y los nombres, que la respuesta de descansos no
  // trae (viaja con ids). Solo los activos: a quien está de baja no se le reparte la rotación.
  const agents = useAgents({ campaignId, status: "active" });
  /**
   * La semana programada, para saber qué días tienen jornada (T-043).
   *
   * Sale de la caché del módulo, que es la misma que usan la grilla y la matriz de turnos: la semana
   * ya leída se pinta al instante y no se pide dos veces. **No bloquea la matriz**: sin ella los
   * descansos se ven igual, lo que no se puede es asignar, porque la regla del día sin turno se
   * quedaría sin con qué decidir.
   */
  const program = useWeekProgram(campaignId, weekStart);
  // El catálogo con el que se registra el descanso. En el backend arranca vacío, así que un catálogo
  // sin estados es un estado real de la pantalla y no una falla.
  const statusCatalog = useAbsenceStatuses();

  const agentList = agents.state.data;
  const weekProgram = program.state.data;

  const matrix = useMemo(
    () =>
      rests.rests === null || agentList === null
        ? null
        : buildRestMatrix(weekStart, agentList, rests.rests, weekProgram),
    [weekStart, agentList, rests.rests, weekProgram],
  );

  // Solo los que están en circulación: con un estado retirado el backend contesta 422, así que
  // ofrecerlo sería ofrecer una escritura que ya se sabe que no entra.
  const statuses = useMemo(
    () => statusCatalog.statuses.filter((it) => it.is_enabled),
    [statusCatalog.statuses],
  );

  // El catálogo entero y no `statuses`: un día guardado puede apuntar a un estado ya retirado.
  const catalogKnown = !statusCatalog.isLoading && statusCatalog.error === null;
  const issues = useMemo(
    () =>
      matrix === null
        ? null
        : buildRestWeekIssues(matrix, weekProgram, catalogKnown ? statusCatalog.statuses : null),
    [matrix, weekProgram, catalogKnown, statusCatalog.statuses],
  );

  // Las dos lecturas que el guardado deja viejas: la matriz, y la semana de la caché —el descanso
  // anula la jornada de ese día, así que la grilla y la matriz de turnos también cambian—.
  const refreshWeek = program.refresh;
  const reloadRests = rests.reload;
  const reloadWeek = useCallback(() => {
    reloadRests();
    refreshWeek();
  }, [reloadRests, refreshWeek]);
  const assignment = useRestAssignment({ onSaved: reloadWeek });
  const [chosenDate, setChosenDate] = useState<IsoDate | null>(null);

  const isPublished = weekProgram?.state === "published";
  // La semana publicada no se corrige desde acá, igual que en la matriz de turnos. Sin programación
  // leída tampoco se ofrece: `restCellBlock` ya frena cada celda, pero sin esto la tabla mostraría
  // controles que ninguna celda va a aceptar.
  const canAssign = canWrite && !isPublished && weekProgram !== null && statuses.length > 0;
  // Mover o quitar no usa el catálogo de estados: el descanso conserva el que tenía.
  const canModify = canWrite && !isPublished && weekProgram !== null;
  const modifyProps = canModify
    ? {
        onModify: (row: RestMatrixRow, date: IsoDate) =>
          onModify({ week: weekProgram, row, date, reloadWeek }),
      }
    : {};
  // El catálogo llegó y no tiene ningún estado en circulación. `isLoading` incluido: mientras viaja,
  // `statuses` está vacío y el aviso diría que no hay estados sin haberlos pedido todavía.
  const catalogIsEmpty =
    !statusCatalog.isLoading && statusCatalog.error === null && statuses.length === 0;

  if (agents.state.status === "error") {
    // Sin maestro no hay filas ni nombres: a diferencia de la matriz de turnos, acá no es una columna
    // que se pierde sino la tabla entera, así que se dice y se ofrece reintentar.
    return <ErrorState message={agents.state.error.message} onRetry={agents.retry} />;
  }

  if (rests.error !== null) {
    return <ErrorState message={rests.error.message} onRetry={rests.reload} />;
  }

  if (matrix === null || issues === null) {
    return <OpsSkeleton rows={8} label="Cargando los descansos de la semana…" />;
  }

  if (matrix.rows.length === 0) {
    return <EmptyState message="La campaña no tiene agentes activos." />;
  }

  // Arranca en el día en curso según el servidor, o en el lunes si la semana no lo contiene. El
  // elegido no se arrastra a otra semana. Mismo criterio que la pantalla de programación.
  const today = weekProgram?.server_today;
  const defaultDate = today !== undefined && matrix.dates.includes(today) ? today : matrix.dates[0];
  const panelDate =
    chosenDate !== null && matrix.dates.includes(chosenDate) ? chosenDate : defaultDate;

  return (
    <div className="flex flex-col gap-3">
      <header className="flex flex-col gap-1">
        <h2 className="font-heading text-[15px] font-semibold uppercase tracking-[.04em]">
          Descansos de la semana
        </h2>
        {/* `role="status"`: los conteos cambian al pasar de una semana a otra sin que nadie los pida. */}
        <p className={MUTED_CLASS} role="status">
          {`${agentsLabel(matrix.rows.length)} ${agree(matrix.rows.length, "activo", "activos")} · ` +
            `${matrix.total} ${agree(matrix.total, "descanso repartido", "descansos repartidos")}`}
          {matrix.agentsWithoutRest === 0
            ? " · todos tienen al menos uno"
            : ` · ${agentsLabel(matrix.agentsWithoutRest)} sin ninguno`}
          .
        </p>
        {/* El límite del contrato, dicho donde se nota: el descanso se registra con un estado de
            programación, pero la consulta semanal devuelve solo los agentes de cada día. */}
        <p className={MUTED_CLASS}>
          La semana dice quién descansa cada día, no con qué estado quedó registrado: la consulta
          devuelve los agentes de cada día y no el estado de cada descanso, así que un descanso
          semanal y unas vacaciones se ven igual.
        </p>
        {/* Cómo se asigna, dicho una vez: la celda vacía es un control y no se nota con solo mirarla.
            Las dos reglas van acá y no celda por celda, que es donde quedan sus motivos. */}
        {canAssign && (
          <p className={MUTED_CLASS}>
            Tocá un día libre para registrarle el descanso, o uno que diga &quot;Descansa&quot;
            para moverlo a otro día o quitarlo. No se ofrecen los días sin turno asignado.
          </p>
        )}
        {canAssign && (
          <div className="mt-1">
            <Button
              variant="secondary"
              onClick={() => onBulkAssign({ campaignId, weekStart, statuses, reloadWeek })}
            >
              Asignar a varios agentes
            </Button>
          </div>
        )}
      </header>

      {/* El descanso de alguien que ya no está en el maestro: se dice en vez de descartarlo, porque
          si no el conteo de la columna hablaría de menos gente de la que descansa ese día. */}
      {matrix.unknownAgentRests > 0 && (
        <p className={NOTICE_CLASS} role="status">
          {`${matrix.unknownAgentRests} ${agree(
            matrix.unknownAgentRests,
            "descanso de la semana es de un agente que no está",
            "descansos de la semana son de agentes que no están",
          )} entre los activos de la campaña —una baja posterior a la asignación—, así que no ${agree(
            matrix.unknownAgentRests,
            "aparece",
            "aparecen",
          )} en la tabla ni en el conteo de los días.`}
        </p>
      )}

      {isPublished && (
        <p className={NOTICE_CLASS} role="status">
          Esta semana está publicada: se puede mirar, pero no asignar descansos desde acá.
        </p>
      )}

      {/* El catálogo con el que se registra el descanso: sin estados no hay con qué asignarlo, y eso
          se dice en vez de ofrecer una lista vacía. */}
      {canWrite && !isPublished && statusCatalog.error !== null && (
        <p className={NOTICE_CLASS} role="status">
          No se pudo leer el catálogo de estados de programación, así que las celdas no ofrecen con
          qué registrar el descanso. {statusCatalog.error.message}
        </p>
      )}

      {canWrite && !isPublished && catalogIsEmpty && (
        <p className={NOTICE_CLASS} role="status">
          No hay estados de programación en circulación: configurá uno para poder registrar
          descansos.
        </p>
      )}

      {/* Sin la semana programada no se puede afirmar qué día tiene turno, que es una de las dos
          reglas del desglose: se dice y no se ofrece asignar. */}
      {canWrite && !isPublished && weekProgram === null && (
        <p className={NOTICE_CLASS} role="status">
          {program.state.status === "error"
            ? "No se pudo leer la programación de la semana, así que no se sabe qué días tienen " +
              `turno y no se puede asignar descanso. ${program.state.error.message}`
            : "Leyendo la programación de la semana para saber qué días tienen turno…"}
        </p>
      )}

      {assignment.error !== null && (
        <p className={NOTICE_CLASS} role="alert">
          No se pudo guardar el descanso: {assignment.error.message}
        </p>
      )}

      <RestWeekIssuesPanel issues={issues} onSelectDate={setChosenDate} {...modifyProps} />

      <RestDayPanel
        matrix={matrix}
        date={panelDate}
        onSelectDate={setChosenDate}
        {...modifyProps}
      />

      {/* Nueve columnas no entran a ancho de laptop: la tabla se desplaza en vez de desbordar el
          panel. Mismo recurso que la matriz de turnos y el maestro de agentes. */}
      <div className="overflow-x-auto">
        <RestMatrixTable
          matrix={matrix}
          statuses={statuses}
          isSaving={assignment.isSaving}
          {...(canAssign
            ? {
                onAssign: (agentId: string, date: IsoDate, statusId: string) =>
                  void assignment.assign(agentId, date, statusId),
              }
            : {})}
          {...modifyProps}
        />
      </div>
    </div>
  );
}

export function DescansosView() {
  const section = opsSectionByKey("descansos");
  const { campaign } = useOpsCampaign();
  const { canWrite } = useOpsPermissions();
  const week = useWeekNavigation({ range: WEEK_RANGE });
  // La asignación masiva abierta, o `null`.
  const [bulk, setBulk] = useState<RestBulkRequest | null>(null);
  // El descanso que se está moviendo o quitando, o `null`.
  const [change, setChange] = useState<RestChangeRequest | null>(null);
  const toast = useToast();

  function handleChanged(request: RestChangeRequest, message: string) {
    setChange(null);
    request.reloadWeek();
    toast.show(message);
  }

  return (
    <div className="flex flex-col gap-[22px]">
      <OpsPageHeader section={section} />

      <section className="panel anim-up px-[22px] py-5" style={{ animationDelay: ".1s" }}>
        <WeekSelector navigation={week} />
      </section>

      <section className="panel anim-up px-[22px] py-5" style={{ animationDelay: ".15s" }}>
        {campaign === null ? (
          <EmptyState message="Elegí una campaña para ver sus descansos de la semana." />
        ) : week.weekStart === null ? (
          <OpsSkeleton rows={8} label="Resolviendo la semana…" />
        ) : (
          /* `key` por campaña: al cambiarla, el panel se vuelve a montar en vez de reusar las dos
             lecturas. `useAsyncResource` conserva los datos de la clave anterior mientras pide la
             nueva, y acá son **dos** lecturas que pueden llegar desfasadas: con el maestro nuevo ya
             en mano y los descansos todavía de la campaña anterior, la tabla mostraría un instante
             con todas las celdas vacías y un aviso de descansos "de agentes dados de baja" que en
             realidad son de la otra campaña. La semana no necesita esto: la comprueban los dos hooks
             contra su lunes. */
          <RestsPanel
            key={campaign.id}
            campaignId={campaign.id}
            weekStart={week.weekStart}
            canWrite={canWrite("descansos")}
            onBulkAssign={setBulk}
            onModify={setChange}
          />
        )}
      </section>

      <Modal isOpen={bulk !== null} onClose={() => setBulk(null)}>
        {bulk !== null && (
          <RestBulkAssignmentForm
            campaignId={bulk.campaignId}
            weekStart={bulk.weekStart}
            statuses={bulk.statuses}
            onSettled={bulk.reloadWeek}
            onClose={() => setBulk(null)}
          />
        )}
      </Modal>

      <Modal isOpen={change !== null} onClose={() => setChange(null)}>
        {change !== null && (
          <RestChangeDialog
            week={change.week}
            row={change.row}
            date={change.date}
            onSaved={(message) => handleChanged(change, message)}
            onClose={() => setChange(null)}
          />
        )}
      </Modal>

      {toast.message !== null && <Toast message={toast.message} />}
    </div>
  );
}
