"use client";

import { useCallback, useMemo, useState } from "react";

import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { useToast } from "@/lib/hooks/useToast";

import { OpsPageHeader } from "../components/layout/OpsPageHeader";
import { RestChangeDialog } from "../components/rests/RestChangeDialog";
import { RestMatrixTable } from "../components/rests/RestMatrixTable";
import { RestSelectionBar, RestToolbar } from "../components/rests/RestToolbar";
import { FloatingMenu } from "../components/shared/FloatingMenu";
import { OpsModal } from "../components/shared/OpsModal";
import { OpsSkeleton } from "../components/shared/OpsSkeleton";
import { OpsToast } from "../components/shared/OpsToast";
import { WeekSelector } from "../components/shared/WeekSelector";
import { useAbsenceStatuses } from "../hooks/useAbsenceStatuses";
import { useAgents } from "../hooks/useAgents";
import { useOpsPermissions } from "../hooks/useOpsPermissions";
import { useRestAssignment } from "../hooks/useRestAssignment";
import { useWeekNavigation } from "../hooks/useWeekNavigation";
import { useWeekProgram } from "../hooks/useWeekProgram";
import { useWeekRests } from "../hooks/useWeekRests";
import { useOpsCampaign } from "../store/OpsCampaignProvider";
import type { IsoDate } from "../types/primitives";
import { normalizeSearchText } from "../utils/agentsFilters";
import { agree } from "../utils/format";
import { restBulkResultLabel } from "../utils/restBulkAssignment";
import {
  buildRestMatrix,
  defaultRestStatus,
  restColumnLabel,
  restKey,
  type RestMatrixRow,
  type RestView,
} from "../utils/restMatrix";
import { buildRestWeekIssues } from "../utils/restWeekIssues";
import { opsSectionByKey } from "../utils/sections";

const WEEK_RANGE = 8;

const NOTICE_CLASS = "text-[12px] text-[var(--accent-800)]";

/** El descanso que se está modificando (T-045). */
interface RestChangeRequest {
  row: RestMatrixRow;
  date: IsoDate;
}

/** Un día libre de alguien que ya descansa otro: puede ser moverlo o darle uno más. */
interface RestPickRequest extends RestChangeRequest {
  anchor: DOMRect;
}

interface RestsPanelProps {
  campaignId: string;
  weekStart: IsoDate;
  /** El rol puede programar descansos (matriz de T-008). Sin esto la matriz es de solo consulta. */
  canWrite: boolean;
}

/**
 * El panel que de verdad pide los datos.
 *
 * Se monta recién con campaña y semana resueltas, así que los hooks nunca arrancan con una clave a
 * medio armar. Mismo recurso que `MatrixPanel` en la matriz de turnos.
 */
function RestsPanel({ campaignId, weekStart, canWrite }: RestsPanelProps) {
  const rests = useWeekRests(campaignId, weekStart);
  // El maestro de la campaña: de acá salen las filas y los nombres, que la respuesta de descansos no
  // trae (viaja con ids). Solo los activos: a quien está de baja no se le reparte la rotación.
  const agents = useAgents({ campaignId, status: "active" });
  /**
   * La semana programada, para saber qué días tienen jornada y con qué estado se descansa.
   *
   * Sale de la caché del módulo, que es la misma que usan la grilla y la matriz de turnos. **No
   * bloquea la matriz**: sin ella los descansos se ven igual, lo que no se puede es asignar.
   */
  const program = useWeekProgram(campaignId, weekStart);
  const statusCatalog = useAbsenceStatuses();
  const toast = useToast();

  const agentList = agents.state.data;
  const weekProgram = program.state.data;

  const matrix = useMemo(
    () =>
      rests.rests === null || agentList === null
        ? null
        : buildRestMatrix(weekStart, agentList, rests.rests, weekProgram),
    [weekStart, agentList, rests.rests, weekProgram],
  );

  // Los que ocupan el día entero y están en circulación: un break no es un descanso semanal, y con un
  // estado retirado el backend contesta 422.
  const statuses = useMemo(
    () => statusCatalog.statuses.filter((it) => it.is_enabled && it.blocks_shifts),
    [statusCatalog.statuses],
  );
  const statusNames = useMemo(
    () => new Map(statusCatalog.statuses.map((it) => [it.id, it.name])),
    [statusCatalog.statuses],
  );
  const statusName = useCallback(
    (statusId: string | null) => (statusId === null ? null : (statusNames.get(statusId) ?? null)),
    [statusNames],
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
  const conflicts = useMemo(
    () =>
      new Map(
        (issues?.conflicts ?? []).flatMap((issue) =>
          issue.dates.map((date) => [restKey(issue.row.agentId, date), issue.message] as const),
        ),
      ),
    [issues],
  );
  const crowded = useMemo(
    () => new Map((issues?.crowdedDays ?? []).map((day) => [day.date, day.message])),
    [issues],
  );

  const refreshWeek = program.refresh;
  const reloadRests = rests.reload;
  const reloadWeek = useCallback(() => {
    reloadRests();
    refreshWeek();
  }, [reloadRests, refreshWeek]);
  const assignment = useRestAssignment({
    campaignId,
    weekStart,
    loaded: rests.rests,
    onSaved: reloadWeek,
  });

  const [view, setView] = useState<RestView>("all");
  const [query, setQuery] = useState("");
  const [filterDate, setFilterDate] = useState<IsoDate | null>(null);
  const [chosenStatusId, setChosenStatusId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const [isAssigningMany, setAssigningMany] = useState(false);
  const [change, setChange] = useState<RestChangeRequest | null>(null);
  const [pick, setPick] = useState<RestPickRequest | null>(null);

  const rows = useMemo(() => {
    if (matrix === null || issues === null) return [];
    const needle = normalizeSearchText(query.trim());
    const inView =
      view === "all"
        ? null
        : new Set(
            (view === "no-rest" ? issues.withoutRest : issues.conflicts).map(
              (issue) => issue.row.agentId,
            ),
          );
    return matrix.rows.filter(
      (row) =>
        (inView === null || inView.has(row.agentId)) &&
        (needle === "" || normalizeSearchText(row.fullName).includes(needle)) &&
        (filterDate === null ||
          row.cells.some((cell) => cell.date === filterDate && cell.resting)),
    );
  }, [matrix, issues, view, query, filterDate]);

  if (agents.state.status === "error") {
    // Sin maestro no hay filas ni nombres: es la tabla entera, no una columna que se pierde.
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

  // La semana publicada no se corrige desde acá, igual que en la matriz de turnos. Sin programación
  // leída tampoco: no se sabría qué días tienen turno.
  const canModify = canWrite && weekProgram !== null && weekProgram.state !== "published";
  const statusId =
    statuses.find((it) => it.id === chosenStatusId)?.id ?? defaultRestStatus(matrix, statuses);
  const canAssign = canModify && statusId !== null;

  /** Por qué no se puede asignar, cuando el rol sí podría. */
  function assignBlock(): string | null {
    if (!canWrite || canAssign) return null;
    if (weekProgram?.state === "published") {
      return "Esta semana está publicada: los descansos se pueden mirar, no cambiar.";
    }
    if (weekProgram === null) {
      return program.state.status === "error"
        ? `No se puede asignar: no se pudo leer qué días tienen turno. ${program.state.error.message}`
        : "Leyendo qué días tienen turno…";
    }
    if (statusCatalog.error !== null) {
      return `No se puede asignar: no se pudieron leer los estados. ${statusCatalog.error.message}`;
    }
    return statusCatalog.isLoading
      ? null
      : "No hay ningún estado de día completo con el que registrar un descanso.";
  }

  function handlePick(row: RestMatrixRow, date: IsoDate, anchor: DOMRect) {
    if (statusId === null) return;
    if (row.restCount === 0) void assignment.assign(row.agentId, date, statusId);
    else setPick({ row, date, anchor });
  }

  function toggleRows(agentIds: readonly string[], isSelected: boolean) {
    setSelectedIds((current) => {
      const next = new Set(current);
      for (const id of agentIds) {
        if (isSelected) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  async function assignSelected(date: IsoDate) {
    if (statusId === null) return;
    setAssigningMany(true);
    const plan = await assignment.assignMany([...selectedIds], date, statusId);
    setAssigningMany(false);
    if (plan === null) return;
    setSelectedIds(new Set());
    toast.show(restBulkResultLabel(plan));
  }

  const block = assignBlock();

  return (
    <>
      <RestToolbar
        view={view}
        onViewChange={setView}
        counts={{
          all: matrix.rows.length,
          "no-rest": issues.withoutRest.length,
          conflicts: new Set(issues.conflicts.map((issue) => issue.row.agentId)).size,
        }}
        query={query}
        onQueryChange={setQuery}
        statuses={canAssign ? statuses : []}
        statusId={statusId ?? ""}
        onStatusChange={setChosenStatusId}
      />

      {canAssign && (
        <RestSelectionBar
          count={selectedIds.size}
          dates={matrix.dates}
          isSaving={isAssigningMany}
          onAssign={(date) => void assignSelected(date)}
          onClear={() => setSelectedIds(new Set())}
        />
      )}

      {block !== null && (
        <p className={NOTICE_CLASS} role="status">
          {block}
        </p>
      )}
      {assignment.error !== null && (
        <ErrorState message={`No se pudo guardar el descanso: ${assignment.error.message}`} />
      )}
      {/* Se dice en vez de descartarlo: si no, el conteo de la columna hablaría de menos gente. */}
      {matrix.unknownAgentRests > 0 && (
        <p className={NOTICE_CLASS} role="status">
          {matrix.unknownAgentRests}{" "}
          {agree(
            matrix.unknownAgentRests,
            "descanso es de un agente inactivo y no aparece.",
            "descansos son de agentes inactivos y no aparecen.",
          )}
        </p>
      )}
      {view === "conflicts" && issues.conflicts.length > 0 && (
        <p className={NOTICE_CLASS}>
          Los descansos con “!” caen sobre algo ya programado. Pasá por encima para ver qué, y tocalos
          para moverlos o quitarlos.
        </p>
      )}

      {rows.length === 0 ? (
        <EmptyState
          message={
            view === "no-rest" && query === "" && filterDate === null
              ? "Todos tienen su descanso."
              : "Nadie cumple con estos filtros."
          }
        />
      ) : (
        <RestMatrixTable
          matrix={matrix}
          rows={rows}
          statusName={statusName}
          pending={assignment.pending}
          crowded={crowded}
          conflicts={conflicts}
          filterDate={filterDate}
          onFilterDate={(date) => setFilterDate((current) => (current === date ? null : date))}
          selectedIds={selectedIds}
          {...(canAssign ? { onToggleRows: toggleRows, onPick: handlePick } : {})}
          {...(canModify
            ? { onModify: (row: RestMatrixRow, date: IsoDate) => setChange({ row, date }) }
            : {})}
        />
      )}
      {filterDate !== null && (
        <button
          type="button"
          onClick={() => setFilterDate(null)}
          className="self-start text-[13px] text-[var(--accent-700)] underline"
        >
          Dejar de filtrar por {restColumnLabel(filterDate)}
        </button>
      )}

      {pick !== null && statusId !== null && (
        <FloatingMenu
          label={`Descanso de ${pick.row.fullName}`}
          anchor={pick.anchor}
          items={[
            ...pick.row.cells
              .filter((cell) => cell.resting)
              .map((cell) => ({
                label: `Mover acá el del ${restColumnLabel(cell.date)}`,
                onSelect: () =>
                  void assignment.move(
                    pick.row.agentId,
                    cell.date,
                    pick.date,
                    cell.statusId ?? statusId,
                  ),
              })),
            {
              label: "Agregar otro descanso",
              onSelect: () => void assignment.assign(pick.row.agentId, pick.date, statusId),
            },
          ]}
          onClose={() => setPick(null)}
        />
      )}

      <OpsModal isOpen={change !== null} onClose={() => setChange(null)}>
        {change !== null && weekProgram !== null && (
          <RestChangeDialog
            week={weekProgram}
            row={change.row}
            date={change.date}
            onSaved={(message) => {
              setChange(null);
              reloadWeek();
              toast.show(message);
            }}
            onClose={() => setChange(null)}
          />
        )}
      </OpsModal>

      {toast.message !== null && <OpsToast message={toast.message} />}
    </>
  );
}

/**
 * La vista semanal de descansos: quién descansa cada día y a quién le falta (T-042 a T-049).
 *
 * **Todo pasa en la tabla**, que entra en una pantalla: el conteo de cada día está en su encabezado, y
 * lo que había que revisar en paneles aparte son vistas de las mismas filas. La rotación se hace al
 * copiar una semana, en Programación (T-047).
 *
 * **Sí exige campaña**, igual que la matriz de turnos: `GET /descansos` la pide.
 */
export function DescansosView() {
  const section = opsSectionByKey("descansos");
  const { campaign } = useOpsCampaign();
  const { canWrite } = useOpsPermissions();
  const week = useWeekNavigation({ range: WEEK_RANGE, inUrl: true });

  return (
    // El alto de la ventana menos el margen del módulo (`py-7`), arriba y abajo.
    <div className="flex h-[calc(100vh-56px)] min-h-[460px] flex-col gap-3">
      <OpsPageHeader
        section={section}
        action={
          <div className="flex-1">
            <WeekSelector navigation={week} />
          </div>
        }
      />

      {campaign === null ? (
        <EmptyState message="Elegí una campaña para ver sus descansos de la semana." />
      ) : week.weekStart === null ? (
        <OpsSkeleton rows={8} label="Resolviendo la semana…" />
      ) : (
        /* `key` por campaña y semana: el panel se vuelve a montar en vez de mostrar un instante las
           lecturas de la anterior, y lo marcado o filtrado no se arrastra. */
        <RestsPanel
          key={`${campaign.id}|${week.weekStart}`}
          campaignId={campaign.id}
          weekStart={week.weekStart}
          canWrite={canWrite("descansos")}
        />
      )}
    </div>
  );
}
