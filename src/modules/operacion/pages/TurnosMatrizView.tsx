"use client";

import { useEffect, useMemo, useState } from "react";

import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/lib/hooks/useToast";

import { OpsPageHeader } from "../components/layout/OpsPageHeader";
import { OpsSkeleton } from "../components/shared/OpsSkeleton";
import { OpsToast } from "../components/shared/OpsToast";
import { ViewTabs } from "../components/shared/ViewTabs";
import { WeekSelector } from "../components/shared/WeekSelector";
import { RemoveShiftsDialog } from "../components/shifts/RemoveShiftsDialog";
import { ShiftMatrixTable } from "../components/shifts/ShiftMatrixTable";
import { ShiftPalette } from "../components/shifts/ShiftPalette";
import { ShiftSectionTabs } from "../components/shifts/ShiftSectionTabs";
import { useAgents } from "../hooks/useAgents";
import { useOpsPermissions } from "../hooks/useOpsPermissions";
import { useShiftMatrix } from "../hooks/useShiftMatrix";
import { useShiftTemplates } from "../hooks/useShiftTemplates";
import { useWeekNavigation } from "../hooks/useWeekNavigation";
import { useOpsCampaign } from "../store/OpsCampaignProvider";
import type { Agent } from "../types/agent";
import type { Campaign } from "../types/campaign";
import type { IsoDate } from "../types/primitives";
import type { ShiftTemplate } from "../types/shift";
import { normalizeSearchText } from "../utils/agentsFilters";
import { agentsLabel } from "../utils/format";
import { selectionBounds, type GridSelection } from "../utils/gridSelection";
import { restColumnLabel } from "../utils/restMatrix";
import { opsSectionByKey } from "../utils/sections";
import { buildHoursSummaries, hasHoursDifference } from "../utils/shiftHoursSummary";
import { matrixAssignmentLabel, matrixRemovalLabel, type ShiftView } from "../utils/shiftMatrix";
import { sortShiftTemplatesByName } from "../utils/shiftTemplatesFilters";
import { buildShiftWeekIssues } from "../utils/shiftWeekIssues";

const WEEK_RANGE = 8;

const NOTICE_CLASS = "text-[12px] text-[var(--accent-800)]";

// Identidad estable para el maestro sin datos: un `[]` nuevo por render rehacería el resumen de horas
// en cada pasada.
const NO_AGENTS: readonly Agent[] = [];

interface MatrixPanelProps {
  /** Entera y no solo su id: de ella sale el horario contra el que se comparan las jornadas. */
  campaign: Campaign;
  weekStart: IsoDate;
  /** El rol puede configurar turnos (matriz de T-008). Sin esto, la matriz es de solo lectura. */
  canWrite: boolean;
}

/**
 * El panel que de verdad pide los datos.
 *
 * Se monta recién con campaña y semana resueltas: así los hooks nunca arrancan con una clave a medio
 * armar.
 */
function MatrixPanel({ campaign, weekStart, canWrite }: MatrixPanelProps) {
  const matrix = useShiftMatrix(campaign.id, weekStart);
  const { templates, isLoading: templatesLoading, error: templatesError } = useShiftTemplates();
  // De acá salen las horas contratadas, que `GET /programacion` no manda.
  const agents = useAgents({ campaignId: campaign.id, status: "active" });
  const toast = useToast();

  const [view, setView] = useState<ShiftView>("all");
  const [query, setQuery] = useState("");
  const [selection, setSelection] = useState<GridSelection | null>(null);
  const [isRemoving, setRemoving] = useState(false);

  // Solo los activos: una plantilla retirada "deja de ofrecerse para asignar" (C-11).
  const options = useMemo(
    () => sortShiftTemplatesByName(templates.filter((it) => it.is_enabled)),
    [templates],
  );

  const agentsFailed = agents.state.status === "error";
  const agentList = agentsFailed ? NO_AGENTS : (agents.state.data ?? NO_AGENTS);
  const contractsKnown = !agentsFailed && agents.state.data !== null;
  const restsKnown = matrix.restsError === null;

  const summaries = useMemo(
    () => (matrix.matrix === null ? {} : buildHoursSummaries(matrix.matrix, agentList)),
    [matrix.matrix, agentList],
  );
  const issues = useMemo(
    () =>
      matrix.matrix === null
        ? null
        : buildShiftWeekIssues(matrix.matrix, {
            operatingRange: {
              campaignName: campaign.name,
              operatingStart: campaign.operating_start,
              operatingEnd: campaign.operating_end,
            },
            summaries,
            restsKnown,
            contractsKnown,
          }),
    [matrix.matrix, campaign, summaries, restsKnown, contractsKnown],
  );
  const outside = useMemo(
    () =>
      new Map(
        (issues?.warnings ?? [])
          .filter((issue) => issue.rule === "outside-operating")
          .map((issue) => [issue.agentId, issue.message] as const),
      ),
    [issues],
  );

  const allRows = useMemo(() => matrix.matrix?.rows ?? [], [matrix.matrix]);
  const byView = useMemo(
    () => ({
      all: allRows,
      missing: allRows.filter((row) => row.missingDays > 0),
      hours: allRows.filter((row) => hasHoursDifference(summaries[row.agentId])),
      outside: allRows.filter((row) => outside.has(row.agentId)),
    }),
    [allRows, summaries, outside],
  );
  const rows = useMemo(() => {
    const needle = normalizeSearchText(query.trim());
    return needle === ""
      ? byView[view]
      : byView[view].filter((row) => normalizeSearchText(row.fullName).includes(needle));
  }, [byView, view, query]);

  // Lo marcado son posiciones en pantalla: si cambian las filas, señalaría a otros agentes.
  const rowKeys = rows.map((row) => row.agentId).join();
  useEffect(() => {
    setSelection(null);
  }, [rowKeys]);

  if (matrix.isLoading) return <OpsSkeleton rows={8} label="Cargando los turnos de la semana…" />;
  if (matrix.error !== null) {
    return <ErrorState message={matrix.error.message} onRetry={matrix.reload} />;
  }
  if (matrix.matrix === null || allRows.length === 0) {
    return <EmptyState message="La campaña no tiene agentes activos en esta semana." />;
  }

  const { dates } = matrix.matrix;
  const isPublished = matrix.weekState === "published";
  const canAssign = canWrite && !isPublished && options.length > 0;

  const bounds = selection === null ? null : selectionBounds(selection);
  const selectedRows = bounds === null ? [] : rows.slice(bounds.firstRow, bounds.lastRow + 1);
  const selectedDates = bounds === null ? [] : dates.slice(bounds.firstSlot, bounds.lastSlot + 1);
  const selectionLabel =
    selectedRows.length === 0
      ? null
      : `${selectedRows.length === 1 ? selectedRows[0]!.fullName : agentsLabel(selectedRows.length)} · ${
          selectedDates.length === 1
            ? restColumnLabel(selectedDates[0]!)
            : `${restColumnLabel(selectedDates[0]!)} a ${restColumnLabel(selectedDates[selectedDates.length - 1]!)}`
        }`;

  async function assign(template: ShiftTemplate) {
    if (selectedRows.length === 0) {
      toast.show("Primero marcá los días en la tabla");
      return;
    }
    const chosen = selectedDates;
    const result = await matrix.assign(
      selectedRows.map((row) => row.agentId),
      chosen,
      template,
    );
    if (result !== null) toast.show(matrixAssignmentLabel(template, chosen, result));
  }

  async function removeSelected() {
    setRemoving(false);
    const result = await matrix.remove(
      selectedRows.map((row) => row.agentId),
      selectedDates,
    );
    if (result !== null) toast.show(matrixRemovalLabel(result));
  }

  /** Por qué no se puede asignar, cuando el rol sí podría. */
  function assignBlock(): string | null {
    if (!canWrite || canAssign) return null;
    if (isPublished) return "Esta semana está publicada: los turnos se pueden mirar, no cambiar.";
    if (templatesError !== null) {
      return `No se puede asignar: no se pudo leer la biblioteca. ${templatesError.message}`;
    }
    return templatesLoading ? null : "No hay turnos activos en la biblioteca para asignar.";
  }

  const block = assignBlock();

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <ViewTabs
          label="Qué agentes ver"
          tabs={[
            { id: "all", label: "Todos", count: byView.all.length },
            { id: "missing", label: "Con días sin turno", count: byView.missing.length },
            { id: "hours", label: "Horas distintas al contrato", count: byView.hours.length },
            { id: "outside", label: "Fuera de horario", count: byView.outside.length },
          ]}
          value={view}
          onChange={setView}
        />
        <Input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar agente…"
          aria-label="Buscar agente"
          className="w-[200px]"
        />
      </div>

      {canAssign && (
        <ShiftPalette
          templates={options}
          selectionLabel={selectionLabel}
          isSaving={matrix.isSaving}
          onAssign={(template) => void assign(template)}
          onRemove={() => setRemoving(true)}
          onClearSelection={() => setSelection(null)}
        />
      )}

      {block !== null && (
        <p className={NOTICE_CLASS} role="status">
          {block}
        </p>
      )}
      {matrix.assignError !== null && (
        <ErrorState message={`No se pudo guardar el turno: ${matrix.assignError.message}`} />
      )}
      {matrix.removeError !== null && (
        <ErrorState message={`No se pudo quitar el turno: ${matrix.removeError.message}`} />
      )}
      {agents.state.status === "error" && (
        <p className={NOTICE_CLASS} role="status">
          No se pudieron leer las horas contratadas. {agents.state.error.message}
        </p>
      )}
      {matrix.restsError !== null && (
        <p className={NOTICE_CLASS} role="status">
          No se pudieron leer los descansos: un día de descanso se ve como un día sin turno.{" "}
          {matrix.restsError.message}
        </p>
      )}

      {rows.length === 0 ? (
        <EmptyState
          message={
            query === "" ? "No queda ningún agente en esta vista." : "Nadie cumple con estos filtros."
          }
        />
      ) : (
        <ShiftMatrixTable
          dates={dates}
          rows={rows}
          summaries={summaries}
          outside={outside}
          selection={selection}
          {...(canAssign ? { onSelect: setSelection, onErase: () => setRemoving(true) } : {})}
        />
      )}

      <Modal isOpen={isRemoving && selectionLabel !== null} onClose={() => setRemoving(false)}>
        <RemoveShiftsDialog
          selectionLabel={selectionLabel ?? ""}
          onConfirm={() => void removeSelected()}
          onClose={() => setRemoving(false)}
        />
      </Modal>

      {toast.message !== null && <OpsToast message={toast.message} />}
    </>
  );
}

/**
 * La semana de turnos: quién trabaja cuándo, y asignarlo sobre la misma tabla (T-038 a T-041).
 *
 * Cuelga de Turnos (`/operacion/turnos/matriz`) y no es una sub-pestaña propia: trabaja sobre la misma
 * biblioteca, con el mismo permiso. **Sí exige campaña**, al revés que la biblioteca.
 *
 * No distingue los turnos personalizados de los de la biblioteca, porque el contrato no manda de qué
 * plantilla salió cada jornada (ver `utils/shiftMatrix.ts`).
 */
export function TurnosMatrizView() {
  const section = opsSectionByKey("turnos");
  const { campaign } = useOpsCampaign();
  const { canWrite } = useOpsPermissions();
  const week = useWeekNavigation({ range: WEEK_RANGE, inUrl: true });

  return (
    // El alto de la ventana menos el margen del módulo (`py-7`), arriba y abajo.
    <div className="flex h-[calc(100vh-56px)] min-h-[460px] flex-col gap-3">
      <OpsPageHeader
        section={section}
        action={
          <div className="flex flex-1 flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <WeekSelector navigation={week} />
            <ShiftSectionTabs current="week" />
          </div>
        }
      />

      {campaign === null ? (
        <EmptyState message="Elegí una campaña para ver sus turnos de la semana." />
      ) : week.weekStart === null ? (
        <OpsSkeleton rows={8} label="Resolviendo la semana…" />
      ) : (
        /* `key` por campaña y semana: lo marcado y lo filtrado no se arrastran. */
        <MatrixPanel
          key={`${campaign.id}|${week.weekStart}`}
          campaign={campaign}
          weekStart={week.weekStart}
          canWrite={canWrite("turnos")}
        />
      )}
    </div>
  );
}
