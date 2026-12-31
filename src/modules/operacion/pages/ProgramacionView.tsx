"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";

import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Spinner } from "@/components/ui/Spinner";
import { useAsyncResource } from "@/lib/hooks/useAsyncResource";
import { useToast } from "@/lib/hooks/useToast";
import { formatDayKey } from "@/lib/utils/date";
import {
  addDays,
  addWeeks,
  datesInRange,
  mondayOf,
  parseISODate,
  toISODate,
} from "@/lib/utils/week";

import { listAbsenceStatuses } from "../api/absenceStatuses";
import { OpsPageHeader } from "../components/layout/OpsPageHeader";
import { AssignMenu } from "../components/program/AssignMenu";
import { AssignRangeDialog } from "../components/program/AssignRangeDialog";
import { ProgramApplyShift, applyResultLabel } from "../components/program/ProgramApplyShift";
import { ProgramFilters } from "../components/program/ProgramFilters";
import { ProgramGrid } from "../components/program/ProgramGrid";
import { ProgramPalette } from "../components/program/ProgramPalette";
import { PublishWeekDialog } from "../components/program/PublishWeekDialog";
import { WeekCopyDialog } from "../components/program/WeekCopyDialog";
import { FloatingMenu, type FloatingMenuItem } from "../components/shared/FloatingMenu";
import { OpsModal } from "../components/shared/OpsModal";
import { OpsSkeleton } from "../components/shared/OpsSkeleton";
import { OpsToast } from "../components/shared/OpsToast";
import { WeekSelector } from "../components/shared/WeekSelector";
import { buildSlots, dayKey } from "../engine";
import { useAgents } from "../hooks/useAgents";
import { useCampaignActivities } from "../hooks/useCampaignActivities";
import { useOpsPermissions } from "../hooks/useOpsPermissions";
import { useProgramDraft } from "../hooks/useProgramDraft";
import { useProgramFilters, type ProgramFiltersState } from "../hooks/useProgramFilters";
import { useProgramSave } from "../hooks/useProgramSave";
import { usePublishWeek } from "../hooks/usePublishWeek";
import { useProgramSelectors } from "../hooks/useProgramSelectors";
import { useProgramShiftApply } from "../hooks/useProgramShiftApply";
import type { WeekNavigation } from "../hooks/useWeekNavigation";
import { useWeekProgram } from "../hooks/useWeekProgram";
import { useOpsCampaign } from "../store/OpsCampaignProvider";
import { opsCellVisual } from "../theme/cell";
import type { Weekday } from "../types/primitives";
import type { DayProgram, ProgramCellContent } from "../types/program";
import type { WeekPublicationState } from "../types/publication";
import { sortActivitiesByOrder } from "../utils/activitiesFilters";
import type { GridSelection } from "../utils/gridSelection";
import {
  assignContent,
  isRejectedDay,
  rejectedDaysLabel,
  skippedLabel,
} from "../utils/programAssign";
import { filterDates, filterProgramRows } from "../utils/programFilters";
import { fitsSlots, programGridRows } from "../utils/programGrid";
import {
  commonContent,
  programSelectionLabel,
  selectedProgramRows,
} from "../utils/programSelection";
import { opsSectionByKey } from "../utils/sections";

// El mismo rango que `/horarios` del portal de Junta. El backend no publica límites de navegación
// (no hay `can_navigate_prev/next` en `WeekProgramOut`) y C-17 —qué rango necesita Planeación para
// trabajar semanas futuras— sigue abierta, así que el rango lo fija el cliente.
const WEEK_RANGE = 8;

// Copy del acuerdo: en pantalla una semana está "En construcción" o "Publicada", nunca "Borrador".
const WEEK_STATE_LABEL: Record<WeekPublicationState, string> = {
  draft: "En construcción",
  published: "Publicada",
};

const WEEKDAY_LABEL: Record<Weekday, string> = {
  monday: "Lun",
  tuesday: "Mar",
  wednesday: "Mié",
  thursday: "Jue",
  friday: "Vie",
  saturday: "Sáb",
  sunday: "Dom",
};

function weekLabel(weekStart: string): string {
  const end = toISODate(addDays(parseISODate(weekStart), 6));
  return `${formatDayKey(weekStart)} – ${formatDayKey(end)}`;
}

type ActionsMenu =
  | { kind: "week"; anchor: DOMRect }
  | { kind: "row"; day: DayProgram; anchor: DOMRect };

type OpenMenu = ActionsMenu | { kind: "assign"; anchor: DOMRect };

interface WeekPanelProps {
  campaignId: string;
  weekStart: string;
  /** Los lunes a los que se puede navegar: son los que se ofrecen al copiar una semana. */
  weeks: readonly string[];
  onOpenWeek: (weekStart: string) => void;
  filtersState: ProgramFiltersState;
  /** Arma el encabezado de la pantalla con las acciones de la semana. */
  renderHeader: (actions: ReactNode) => ReactNode;
}

/**
 * Los agentes de la semana elegida, con sus derivados.
 *
 * Va aparte de la vista para que el estado de la lectura dependa solo de la campaña y el lunes: la
 * selección vive arriba y acá solo se pide, se deriva y se pinta.
 */
function WeekPanel({
  campaignId,
  weekStart,
  weeks,
  onOpenWeek,
  filtersState,
  renderHeader,
}: WeekPanelProps) {
  const { state, key, isRevalidating, revalidateError, refresh } = useWeekProgram(
    campaignId,
    weekStart,
  );
  const loaded = state.status === "success" || state.status === "empty" ? state.data : null;
  // Lo que se pinta es la semana con el borrador encima, no la del servidor: así los derivados
  // (horas, acumulado, cobertura) muestran lo que se está editando.
  const { week, draft, dirtyDayKeys, setDays, clearDay, discardWeek } = useProgramDraft(
    key,
    loaded,
  );
  const { activities } = useCampaignActivities(campaignId);
  // Ordenado una vez acá y no dentro de la leyenda: igual que `ActivitiesTable`, el componente
  // recibe la lista como la va a pintar y no decide el orden.
  const legendActivities = useMemo(() => sortActivitiesByOrder(activities), [activities]);
  // El catálogo de estados no depende de la campaña ni de la semana, así que se pide una vez y sin
  // caché: es la misma lectura que hace la pantalla del agente. Un catálogo que no cargó deja la
  // leyenda sin su grupo de estados, no la pantalla sin programación.
  const { state: statusesState } = useAsyncResource(listAbsenceStatuses, []);
  const statuses = useMemo(
    () =>
      statusesState.status === "success" || statusesState.status === "empty"
        ? statusesState.data
        : [],
    [statusesState],
  );
  const { state: saveState, saveDays } = useProgramSave(key, draft);
  const { state: publishState, publish } = usePublishWeek(campaignId);
  // Quien solo consulta la programación no ve las acciones que la cambian (T-008). Se ocultan y
  // no se deshabilitan: un botón gris sin explicación deja al Líder preguntándose qué le falta.
  const { canWrite } = useOpsPermissions();
  const canEdit = canWrite("programacion");
  // Solo los estados en circulación se ofrecen para programar un descanso: uno retirado del catálogo
  // no es una opción. Se filtra acá y no dentro del control, por el mismo criterio que el orden de la
  // leyenda: el componente recibe la lista como la va a pintar.
  const enabledStatuses = statuses.filter((status) => status.is_enabled);
  // Se le pasa la semana **ya mezclada con el borrador**: reaplicar un turno tiene que partir de lo
  // que se está editando, no de lo último que contestó el servidor.
  const shiftApply = useProgramShiftApply(week, setDays);

  const toast = useToast();
  // Qué diálogo está abierto. `applyDays` son los días a los que se les va a aplicar un turno.
  const [dialog, setDialog] = useState<"copy" | "publish" | "range" | null>(null);
  const [applyDays, setApplyDays] = useState<readonly DayProgram[] | null>(null);
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const [selection, setSelection] = useState<GridSelection | null>(null);

  const { filters } = filtersState;
  const dates = useMemo(
    () => (week === null ? [] : datesInRange(week.week_start, week.week_end)),
    [week],
  );
  // `server_today` manda sobre el reloj del navegador para decidir cuál es el día en curso.
  const shownDates = useMemo(
    () => (week === null ? [] : filterDates(dates, filters.days, week.server_today)),
    [week, dates, filters.days],
  );
  // Con varios días no hay uno del cual resumir la cobertura ni al que aplicarle un turno, así que
  // esos dos bloques no se muestran.
  const date = shownDates.length === 1 ? shownDates[0]! : null;
  const allRows = useMemo(
    () => (week === null ? [] : programGridRows(week, shownDates)),
    [week, shownDates],
  );
  const rows = useMemo(
    () => filterProgramRows(allRows, filters, dirtyDayKeys),
    [allRows, filters, dirtyDayKeys],
  );
  // Los cambios sin guardar que los filtros dejan fuera de la vista: siguen bloqueando la publicación,
  // así que se cuentan aparte para que se sepa dónde buscarlos.
  const hiddenDirtyCount =
    dirtyDayKeys.size -
    rows.filter(({ day }) => dirtyDayKeys.has(dayKey(day.agent_id, day.date))).length;
  const agentOptions = useMemo(
    () => (week?.agents ?? []).map((agent) => ({ id: agent.agent_id, label: agent.full_name })),
    [week?.agents],
  );
  // Una actividad retirada no se puede asignar. La que siga pintada en una semana vieja se lee al pasar
  // por la celda.
  const paletteActivities = useMemo(
    () => legendActivities.filter((activity) => activity.is_enabled),
    [legendActivities],
  );
  const activityOptions = useMemo(
    () => legendActivities.map((activity) => ({ id: activity.id, label: activity.name })),
    [legendActivities],
  );

  // Los días que se programaron con otras franjas y hay que rehacer para poder guardarlos.
  const misfits = useMemo(
    () =>
      week === null
        ? 0
        : rows.filter(
            ({ day }) =>
              !fitsSlots(
                day,
                { start: week.operating_start, end: week.operating_end },
                week.slot_minutes,
              ),
          ).length,
    [week, rows],
  );

  const { coverage } = useProgramSelectors(week, activities, date);

  // Lo marcado son posiciones en pantalla: si cambian las filas, señalaría a otros agentes.
  const rowKeys = rows.map((row) => row.key).join();
  useEffect(() => {
    setSelection(null);
  }, [rowKeys]);

  const isDirty = dirtyDayKeys.size > 0;
  // El borrador vive en memoria (`useProgramDraft`), así que cerrar la pestaña lo pierde.
  useEffect(() => {
    if (!isDirty) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isDirty]);

  // Qué actividades tiene habilitadas cada agente, que no viaja con la programación. Si esta lectura
  // falla se deja asignar igual: el backend valida al guardar.
  const { state: agentsState } = useAgents({ campaignId, status: "active" });
  const allowedByAgent = useMemo(
    () =>
      new Map(
        agentsState.status === "success"
          ? agentsState.data.map((agent) => [agent.id, new Set(agent.allowed_activity_ids)])
          : [],
      ),
    [agentsState],
  );

  const contractedByAgent = useMemo(
    () =>
      new Map(
        agentsState.status === "success"
          ? agentsState.data.map((agent) => [agent.id, agent.weekly_contracted_hours])
          : [],
      ),
    [agentsState],
  );

  const today = week?.server_today ?? "";
  const conflictRules = useMemo(
    () => ({
      allowedByAgent,
      retiredIds: new Set(
        [...activities, ...statuses].filter((it) => !it.is_enabled).map((it) => it.id),
      ),
      today,
    }),
    [allowedByAgent, activities, statuses, today],
  );

  const slots = useMemo(
    () =>
      week === null
        ? []
        : buildSlots({ start: week.operating_start, end: week.operating_end }, week.slot_minutes),
    [week],
  );
  const selected = useMemo(
    () => selectedProgramRows(rows, slots, selection),
    [rows, slots, selection],
  );
  const selectionLabel = programSelectionLabel(selected);
  // Por agente y no por fila: con la semana entera el mismo agente está siete veces.
  const selectedAgentIds = new Set(selected.map(({ row }) => row.day.agent_id));
  const missingCounts = new Map(
    paletteActivities.map((activity) => [
      activity.id,
      [...selectedAgentIds].filter((id) => allowedByAgent.get(id)?.has(activity.id) === false)
        .length,
    ]),
  );
  const unavailableIds = new Set(
    selectedAgentIds.size === 0
      ? []
      : [...missingCounts].flatMap(([id, count]) => (count === selectedAgentIds.size ? [id] : [])),
  );

  /** Pone eso en lo marcado, o lo vacía. Lo marcado queda: corregir es tocar otra actividad. */
  function assign(content: ProgramCellContent | null, name: string) {
    if (week === null || selected.length === 0) {
      toast.show("Primero marcá las franjas en la grilla");
      return;
    }
    const result = assignContent(selected, content, week.slot_minutes, conflictRules);
    setDays(result.edits);
    // Se dice solo lo que no se hizo: lo que sí, se ve en la grilla.
    const skipped = skippedLabel(result, name);
    if (skipped !== null) toast.show(skipped);
  }

  const dirtyDays = useMemo(
    () =>
      (week?.agents ?? [])
        .flatMap((agent) => agent.days)
        .filter((day) => dirtyDayKeys.has(dayKey(day.agent_id, day.date))),
    [week, dirtyDayKeys],
  );
  // Los que el backend va a rechazar no se mandan: se dice cuáles son y por qué.
  const rejectedDays = dirtyDays.filter((day) => isRejectedDay(day, conflictRules));

  async function saveAll() {
    if (week === null) return;
    const saved = await saveDays(dirtyDays.filter((day) => !rejectedDays.includes(day)));
    if (saved > 0) toast.show(saved === 1 ? "1 día guardado" : `${saved} días guardados`);
  }

  function applyShift() {
    if (applyDays === null) return;
    const result = shiftApply.applyToDays(applyDays);
    setApplyDays(null);
    if (result !== null) toast.show(applyResultLabel(result));
  }

  function applyScopeLabel(days: readonly DayProgram[]): string {
    const row = rows.find(({ day }) => day === days[0]);
    const who =
      days.length === 1 && row !== undefined
        ? row.fullName
        : date === null
          ? `Los ${days.length} días que se ven en la grilla`
          : `Los ${days.length} agentes que se ven en la grilla`;
    return date === null ? who : `${who} · ${formatDayKey(date)}`;
  }

  const openRowActions = useCallback(
    (day: DayProgram, anchor: DOMRect) => setMenu({ kind: "row", day, anchor }),
    [],
  );

  function menuItems(open: ActionsMenu): FloatingMenuItem[] {
    if (open.kind === "week") {
      return [
        {
          label: "Poner breaks y almuerzos…",
          onSelect: () => setApplyDays(rows.map((row) => row.day)),
          disabled: rows.length === 0,
        },
        { label: "Copiar una semana…", onSelect: () => setDialog("copy") },
        {
          label: "Descartar los cambios",
          onSelect: discardWeek,
          disabled: !isDirty,
          hint: "No hay cambios sin guardar",
        },
      ];
    }
    const { day } = open;
    return [
      {
        label: "Poner break y almuerzo…",
        onSelect: () => setApplyDays([day]),
        disabled: day.shift === null,
        hint: "Descansa o no tiene turno ese día",
      },
      {
        label: "Vaciar el día",
        onSelect: () => setDays([{ day, segments: [] }]),
        disabled: day.segments.length === 0,
        hint: "No tiene nada programado",
      },
      {
        label: "Deshacer sus cambios",
        onSelect: () => clearDay(day),
        disabled: !dirtyDayKeys.has(dayKey(day.agent_id, day.date)),
        hint: "No tiene cambios sin guardar",
      },
    ];
  }

  const actions = canEdit && week !== null && (
    <div className="flex items-center gap-2">
      <Button onClick={() => void saveAll()} disabled={dirtyDays.length === rejectedDays.length || saveState.isSaving}>
        {saveState.isSaving
          ? `Guardando ${saveState.done}/${saveState.total}`
          : isDirty
            ? `Guardar (${dirtyDayKeys.size})`
            : "Guardar"}
      </Button>
      {week.state === "draft" && (
        <Button
          variant="secondary"
          onClick={() => setDialog("publish")}
          disabled={isDirty || publishState.status === "submitting"}
          title={isDirty ? "Guardá o descartá los cambios antes de publicar" : undefined}
        >
          {publishState.status === "submitting" ? "Publicando…" : "Publicar"}
        </Button>
      )}
      <Button
        variant="secondary"
        aria-label="Más acciones de la semana"
        onClick={(event) =>
          setMenu({ kind: "week", anchor: event.currentTarget.getBoundingClientRect() })
        }
      >
        Más ▾
      </Button>
    </div>
  );

  return (
    <>
      {renderHeader(actions)}

      {state.status === "loading" && (
        <OpsSkeleton rows={10} label="Cargando la programación de la semana…" />
      )}

      {state.status === "error" && <ErrorState message={state.error.message} onRetry={refresh} />}

      {/* Falló la revalidación, pero lo que está en pantalla sigue siendo válido: se avisa sin
          tirarlo. */}
      {revalidateError !== null && (
        <p className="text-[12px] text-[var(--accent-800)]">
          No se pudo actualizar la semana: {revalidateError.message}
        </p>
      )}

      {/* Errores de escritura: sin "Reintentar". Los días que fallaron siguen marcados sin guardar, y
          el botón de guardar los vuelve a mandar. */}
      {saveState.failure !== null && (
        <ErrorState
          message={`${saveState.failure.count === 1 ? "1 día no se pudo guardar" : `${saveState.failure.count} días no se pudieron guardar`}: ${saveState.failure.message}`}
        />
      )}
      {publishState.status === "error" && <ErrorState message={publishState.error.message} />}

      {(state.status === "empty" || (state.status === "success" && allRows.length === 0)) && (
        <EmptyState message="Esta campaña no tiene agentes activos en la semana elegida." />
      )}

      {state.status === "success" && week !== null && allRows.length > 0 && (
        <>
          <ProgramFilters
            state={filtersState}
            dates={dates}
            shownDates={shownDates}
            today={week.server_today}
            agents={agentOptions}
            activities={activityOptions}
            weekdayLabels={WEEKDAY_LABEL}
            trailing={
              <>
                {/* La semana ya se ve (viene de la caché) y además se está pidiendo la nueva. */}
                {isRevalidating && (
                  <span role="status" aria-label="Actualizando la semana">
                    <Spinner />
                  </span>
                )}
                {hiddenDirtyCount > 0 && (
                  <span className="text-[12px] text-[var(--accent-800)]">
                    {hiddenDirtyCount} sin guardar fuera de la vista
                  </span>
                )}
                <Badge className="border border-[var(--accent)] text-[var(--accent-700)]">
                  {WEEK_STATE_LABEL[week.state]}
                </Badge>
              </>
            }
          />

          <ProgramPalette
            activities={paletteActivities}
            statuses={enabledStatuses}
            selectionLabel={selectionLabel}
            unavailableIds={unavailableIds}
            missingCounts={missingCounts}
            onClearSelection={() => setSelection(null)}
            onOpenRange={() => setDialog("range")}
            {...(canEdit ? { onAssign: assign } : {})}
          />

          {agentsState.status === "error" && (
            <p role="status" className="text-[12px] text-[var(--accent-800)]">
              No se pudieron leer las horas contratadas ni las actividades habilitadas de los agentes.
            </p>
          )}

          {rejectedDays.length > 0 && (
            <p role="status" className="text-[12px] text-[var(--accent-800)]">
              {rejectedDaysLabel(
                rejectedDays,
                (id) => agentOptions.find((agent) => agent.id === id)?.label ?? id,
              )}
            </p>
          )}

          {misfits > 0 && (
            <p role="status" className="text-[12px] text-[var(--accent-800)]">
              {misfits === 1
                ? "1 fila no calza con las franjas actuales."
                : `${misfits} filas no calzan con las franjas actuales.`}
              {canEdit && " Vaciales el día y volvé a programarlo para poder guardarlas."}
            </p>
          )}

          {rows.length === 0 ? (
            <EmptyState message="Nadie cumple con estos filtros." />
          ) : (
            <ProgramGrid
              rows={rows}
              range={{ start: week.operating_start, end: week.operating_end }}
              slotMinutes={week.slot_minutes}
              activities={activities}
              statuses={statuses}
              showsDate={date === null}
              conflictRules={conflictRules}
              contractedByAgent={contractedByAgent}
              dirtyKeys={dirtyDayKeys}
              coverage={coverage}
              selection={selection}
              {...(canEdit
                ? {
                    onSelect: setSelection,
                    onErase: () => assign(null, ""),
                    onOpenMenu: (anchor: DOMRect) => setMenu({ kind: "assign", anchor }),
                    onOpenActions: openRowActions,
                  }
                : {})}
            />
          )}
        </>
      )}

      {menu?.kind === "assign" && selectionLabel !== null && (
        <AssignMenu
          title={selectionLabel}
          anchor={menu.anchor}
          activities={paletteActivities
            .filter((activity) => !unavailableIds.has(activity.id))
            .map((activity) => ({
              id: activity.id,
              label: activity.name,
              visual: opsCellVisual({ kind: "activity", color: activity.color }),
              content: { kind: "activity", activity_id: activity.id },
            }))}
          statuses={enabledStatuses.map((status) => ({
            id: status.id,
            label: status.name,
            visual: opsCellVisual({ kind: "absence" }),
            content: { kind: "absence", status_id: status.id },
          }))}
          current={commonContent(selected)}
          onAssign={assign}
          onClose={() => setMenu(null)}
        />
      )}

      {menu !== null && menu.kind !== "assign" && (
        <FloatingMenu
          label={menu.kind === "week" ? "Acciones de la semana" : "Acciones del día"}
          anchor={menu.anchor}
          items={menuItems(menu)}
          onClose={() => setMenu(null)}
        />
      )}

      {toast.message !== null && <OpsToast message={toast.message} />}

      <OpsModal isOpen={applyDays !== null} onClose={() => setApplyDays(null)}>
        <ProgramApplyShift
          choices={shiftApply.choices}
          onChoose={shiftApply.setChoice}
          templates={shiftApply.templates}
          templatesLoading={shiftApply.templatesLoading}
          templatesError={shiftApply.templatesError}
          template={shiftApply.template}
          statuses={enabledStatuses}
          blockedBy={shiftApply.blockedBy}
          scopeLabel={applyScopeLabel(applyDays ?? [])}
          onApply={applyShift}
          onClose={() => setApplyDays(null)}
        />
      </OpsModal>

      <OpsModal isOpen={dialog === "publish"} onClose={() => setDialog(null)}>
        <PublishWeekDialog
          weekLabel={weekLabel(weekStart)}
          unprogrammedCount={
            week?.agents.filter((agent) => agent.days.every((day) => day.segments.length === 0))
              .length ?? 0
          }
          onConfirm={() => {
            setDialog(null);
            void publish(weekStart);
          }}
          onClose={() => setDialog(null)}
        />
      </OpsModal>

      <OpsModal isOpen={dialog === "range" && week !== null} onClose={() => setDialog(null)}>
        {week !== null && (
          <AssignRangeDialog
            week={week}
            slots={slots}
            dates={dates}
            weekdayLabels={WEEKDAY_LABEL}
            agents={agentOptions}
            activities={paletteActivities}
            statuses={enabledStatuses}
            rules={conflictRules}
            initialAgentIds={[
              ...(selected.length > 0
                ? selectedAgentIds
                : new Set(rows.map((row) => row.day.agent_id))),
            ]}
            initialDates={
              selected.length > 0
                ? dates.filter((it) => selected.some(({ row }) => row.day.date === it))
                : shownDates
            }
            initialRange={selected[0]?.ranges[0] ?? null}
            onApply={(result, name) => {
              setDialog(null);
              setDays(result.edits);
              const skipped = skippedLabel(result, name);
              toast.show(
                `${name}: ${result.edits.length === 1 ? "1 día cambiado" : `${result.edits.length} días cambiados`}${skipped === null ? "" : `. ${skipped}`}`,
              );
            }}
            onClose={() => setDialog(null)}
          />
        )}
      </OpsModal>

      <OpsModal isOpen={dialog === "copy"} onClose={() => setDialog(null)}>
        <WeekCopyDialog
          campaignId={campaignId}
          weekStart={weekStart}
          isPublished={week?.state === "published"}
          weeks={weeks}
          onOpenWeek={(target) => {
            setDialog(null);
            onOpenWeek(target);
          }}
          onClose={() => setDialog(null)}
        />
      </OpsModal>
    </>
  );
}

/**
 * Vista de la sub-pestaña de Programación.
 *
 * **Entra en una pantalla**: el alto es el de la ventana y lo que se desplaza es la grilla por dentro,
 * así que la paleta y la cobertura están siempre a la vista. El recorrido va de arriba hacia abajo:
 * qué se mira (campaña, semana, día), con qué se llena, y la grilla con su cobertura al pie.
 */
export function ProgramacionView() {
  const section = opsSectionByKey("programacion");
  // La campaña activa es del módulo (T-022): la elige el selector de la cabecera y la resuelve
  // `OpsCampaignProvider` contra el catálogo. Esta vista ya no tiene selector propio ni estado
  // local, que era lo que hacía que cambiarla acá no significara nada en las otras sub-pestañas.
  const { state: campaignsState, campaign } = useOpsCampaign();
  const campaignId = campaign?.id ?? null;

  const filtersState = useProgramFilters();
  const { weekParam, setWeek } = filtersState;

  // El lunes de referencia se resuelve **después de montar**: `new Date()` en el
  // render daría un lunes distinto en el servidor y en el navegador si sus zonas no coinciden, y
  // eso es un desajuste de hidratación. Mismo criterio que `useNowTick` en el chasis.
  const [anchorMonday, setAnchorMonday] = useState<string | null>(null);

  useEffect(() => {
    setAnchorMonday(toISODate(mondayOf(new Date())));
  }, []);

  // Las fechas ISO se comparan como strings sin ambigüedad, así que el rango no necesita aritmética.
  const minWeek =
    anchorMonday === null ? null : toISODate(addWeeks(parseISODate(anchorMonday), -WEEK_RANGE));
  const maxWeek =
    anchorMonday === null ? null : toISODate(addWeeks(parseISODate(anchorMonday), WEEK_RANGE));
  const weeks = useMemo(
    () =>
      anchorMonday === null
        ? []
        : Array.from({ length: WEEK_RANGE * 2 + 1 }, (_unused, index) =>
            toISODate(addWeeks(parseISODate(anchorMonday), index - WEEK_RANGE)),
          ),
    [anchorMonday],
  );
  // La semana elegida sale de la URL. Una que no es un lunes al que se pueda navegar —un enlace viejo
  // o escrito a mano— cae en la de hoy.
  const weekStart = weekParam !== null && weeks.includes(weekParam) ? weekParam : anchorMonday;

  function openWeek(target: string) {
    setWeek(target === anchorMonday ? null : target);
  }

  function shiftWeek(offset: number) {
    if (weekStart === null) return;
    openWeek(toISODate(addWeeks(parseISODate(weekStart), offset)));
  }

  const canGoPrev = weekStart !== null && minWeek !== null && weekStart > minWeek;
  const canGoNext = weekStart !== null && maxWeek !== null && weekStart < maxWeek;

  const navigation: WeekNavigation = {
    weekStart,
    label: weekStart === null ? "…" : weekLabel(weekStart),
    canGoPrev,
    canGoNext,
    canGoToCurrent: weekStart !== null && weekStart !== anchorMonday,
    goPrev: () => shiftWeek(-1),
    goNext: () => shiftWeek(1),
    goToCurrent: () => setWeek(null),
  };
  const renderHeader = (actions: ReactNode) => (
    <OpsPageHeader
      section={section}
      action={
        <div className="flex flex-1 flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <WeekSelector navigation={navigation} />
          {actions}
        </div>
      }
    />
  );
  const showsWeek = campaignId !== null && weekStart !== null;

  return (
    // El alto de la ventana menos el margen del módulo (`py-7`), arriba y abajo.
    <div className="flex h-[calc(100vh-56px)] min-h-[460px] flex-col gap-3">
      {!showsWeek && renderHeader(null)}

      {campaignsState.status === "loading" && (
        <div
          role="status"
          className="flex items-center justify-center gap-2 py-9 text-[13px] text-[var(--neutral-700)]"
        >
          <Spinner />
          <span>Cargando las campañas…</span>
        </div>
      )}

      {campaignsState.status === "empty" && (
        <EmptyState message="No hay campañas habilitadas: sin eso no hay programación que consultar." />
      )}

      {showsWeek && (
        <WeekPanel
          campaignId={campaignId}
          weekStart={weekStart}
          weeks={weeks}
          onOpenWeek={openWeek}
          filtersState={filtersState}
          renderHeader={renderHeader}
        />
      )}
    </div>
  );
}
