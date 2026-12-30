"use client";

import { useEffect, useMemo, useState } from "react";

import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Modal } from "@/components/ui/Modal";
import { Spinner } from "@/components/ui/Spinner";
import { Table, Th, TheadRow } from "@/components/ui/Table";
import { useAsyncResource } from "@/lib/hooks/useAsyncResource";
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
import { ProgramApplyShift } from "../components/program/ProgramApplyShift";
import { ProgramCellLegend } from "../components/program/ProgramCellLegend";
import { ProgramFilters } from "../components/program/ProgramFilters";
import { ProgramGrid } from "../components/program/ProgramGrid";
import { WeekCopyDialog } from "../components/program/WeekCopyDialog";
import { OpsSkeleton } from "../components/shared/OpsSkeleton";
import { dayKey } from "../engine";
import { useCampaignActivities } from "../hooks/useCampaignActivities";
import { useOpsPermissions } from "../hooks/useOpsPermissions";
import { useProgramDraft } from "../hooks/useProgramDraft";
import { useProgramFilters, type ProgramFiltersState } from "../hooks/useProgramFilters";
import { useProgramSave } from "../hooks/useProgramSave";
import { usePublishWeek } from "../hooks/usePublishWeek";
import { useCoverageCheck } from "../hooks/useCoverageCheck";
import { useProgramSelectors } from "../hooks/useProgramSelectors";
import { useProgramShiftApply } from "../hooks/useProgramShiftApply";
import { useWeekProgram } from "../hooks/useWeekProgram";
import { useOpsCampaign } from "../store/OpsCampaignProvider";
import type { CoverageTable } from "../types/coverage";
import type { Weekday } from "../types/primitives";
import type { DayProgram } from "../types/program";
import type { WeekPublicationState } from "../types/publication";
import { sortActivitiesByOrder } from "../utils/activitiesFilters";
import { filterDates, filterProgramRows } from "../utils/programFilters";
import { fitsSlots, programGridRows } from "../utils/programGrid";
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

interface CoverageBlockProps {
  campaignId: string;
  date: string;
  /** La tabla que calculó el motor, la que la grilla va a usar de verdad. */
  computed: CoverageTable;
}

/**
 * El resumen de cobertura del día, con el contraste contra `GET /cobertura`.
 *
 * El contraste es el punto: el cálculo que usa el producto es el del cliente, y la única forma de
 * saber que cuenta bien es ponerlo al lado del del backend. Si alguna celda no coincide, una de las
 * dos está mal y hay que verlo acá, no cuando la grilla ya dependa del número.
 */
function CoverageBlock({ campaignId, date, computed }: CoverageBlockProps) {
  const { state } = useCoverageCheck(campaignId, date);
  const fromApi = state.status === "success" || state.status === "empty" ? state.data : null;

  // Toda celda, no solo los totales: una fila que cuenta mal y un total que compensa se verían bien.
  const mismatches =
    fromApi === null
      ? null
      : computed.hours.filter((hour) => {
          const totalsDiffer = (computed.totals[hour] ?? 0) !== (fromApi.totals[hour] ?? 0);
          const rowsDiffer = computed.rows.some((row) => {
              const apiRow = fromApi.rows.find((it) => it.activity_id === row.activity_id);
              return (row.counts[hour] ?? 0) !== (apiRow?.counts[hour] ?? 0);
            });
          return totalsDiffer || rowsDiffer;
        }).length;

  return (
    <section className="panel anim-up px-[22px] py-5" style={{ animationDelay: ".15s" }}>
      <header className="mb-3 flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="text-[13px] font-semibold tracking-wide text-[var(--text)]">
          Cobertura del {formatDayKey(date)}
        </h2>
        <span className="text-[11px] uppercase tracking-[.12em] text-[var(--neutral-700)]">
          {state.status === "loading" && "Contrastando con GET /cobertura…"}
          {state.status === "error" && `GET /cobertura falló: ${state.error.message}`}
          {mismatches === 0 && "Motor y GET /cobertura coinciden"}
          {mismatches !== null && mismatches > 0 && `${mismatches} horas no coinciden`}
        </span>
      </header>

      <div className="overflow-x-auto">
        <Table>
          <thead>
            <TheadRow>
              <Th>Actividad</Th>
              {computed.hours.map((hour) => (
                <Th key={hour} className="text-right">
                  {hour}
                </Th>
              ))}
            </TheadRow>
          </thead>
          <tbody>
            {computed.rows.map((row) => (
              <tr key={row.activity_id} className="border-b border-[rgba(29,31,32,.12)]">
                <td className="px-3 py-1.5">{row.activity_name}</td>
                {computed.hours.map((hour) => (
                  <td key={hour} className="px-3 py-1.5 text-right tabular-nums">
                    {row.counts[hour] ?? 0}
                  </td>
                ))}
              </tr>
            ))}
            <tr className="border-b border-[rgba(29,31,32,.35)] font-semibold">
              <td className="px-3 py-1.5">Total · motor</td>
              {computed.hours.map((hour) => (
                <td key={hour} className="px-3 py-1.5 text-right tabular-nums">
                  {computed.totals[hour] ?? 0}
                </td>
              ))}
            </tr>
            {fromApi !== null && (
              <tr className="text-[var(--neutral-700)]">
                <td className="px-3 py-1.5">Total · GET /cobertura</td>
                {computed.hours.map((hour) => (
                  <td key={hour} className="px-3 py-1.5 text-right tabular-nums">
                    {fromApi.totals[hour] ?? 0}
                  </td>
                ))}
              </tr>
            )}
          </tbody>
        </Table>
      </div>
    </section>
  );
}

interface WeekPanelProps {
  campaignId: string;
  weekStart: string;
  /** Los lunes a los que se puede navegar: son los que se ofrecen al copiar una semana. */
  weeks: readonly string[];
  onOpenWeek: (weekStart: string) => void;
  filtersState: ProgramFiltersState;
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
}: WeekPanelProps) {
  const { state, key, isRevalidating, revalidateError, refresh } = useWeekProgram(
    campaignId,
    weekStart,
  );
  const loaded = state.status === "success" || state.status === "empty" ? state.data : null;
  // Lo que se pinta es la semana con el borrador encima, no la del servidor: así los derivados
  // (horas, acumulado, cobertura) muestran lo que se está editando.
  const { week, draft, dirtyDayKeys, setDaySegments, clearDay, discardWeek } = useProgramDraft(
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
  const statuses =
    statusesState.status === "success" || statusesState.status === "empty"
      ? statusesState.data
      : [];
  const { state: saveState, saveDay } = useProgramSave(key, draft);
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
  const shiftApply = useProgramShiftApply(week, setDaySegments);

  // La copia de una semana (T-047).
  const [isCopyOpen, setCopyOpen] = useState(false);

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

  /**
   * Las escrituras de una fila, mientras la grilla no se edita: aplicar el turno, vaciar el día y
   * guardar el borrador. Pintar celdas es T-057; vaciar no necesita partir tramos, y es además como el
   * backend borra la programación de un día (`segments: []`). Quien solo consulta no ve la columna.
   */
  function renderActions(day: DayProgram) {
    const isDirty = dirtyDayKeys.has(dayKey(day.agent_id, day.date));
    return (
      <span className="flex items-center gap-2">
        {/* Aplicar el turno a un solo agente-día. Repetirlo agente por agente
            es el "varios" del desglose de T-039; "toda la campaña" es el botón
            del panel de arriba. */}
        <button
          type="button"
          onClick={() => shiftApply.applyToDays([day])}
          disabled={shiftApply.blockedBy !== null || day.shift === null}
          title={
            day.shift === null
              ? "Este agente no tiene jornada ese día: descansa o no tiene turno asignado"
              : (shiftApply.blockedBy ?? undefined)
          }
          className="text-[12px] text-[var(--accent-700)] underline disabled:opacity-45 disabled:no-underline"
        >
          Aplicar turno
        </button>
        <button
          type="button"
          onClick={() => setDaySegments(day, [])}
          disabled={day.segments.length === 0}
          className="text-[12px] text-[var(--accent-700)] underline disabled:opacity-45 disabled:no-underline"
        >
          Vaciar el día
        </button>
        {isDirty && (
          <>
            <Badge className="border border-[var(--accent-800)] text-[var(--accent-800)]">
              sin guardar
            </Badge>
            <button
              type="button"
              onClick={() => void saveDay(day)}
              disabled={saveState.status === "submitting"}
              className="text-[12px] font-semibold text-[var(--accent-700)] underline disabled:opacity-45"
            >
              Guardar
            </button>
            <button
              type="button"
              onClick={() => clearDay(day)}
              className="text-[12px] text-[var(--accent-700)] underline"
            >
              Restaurar
            </button>
          </>
        )}
      </span>
    );
  }

  return (
    <>
      <section className="panel anim-up px-[22px] py-5" style={{ animationDelay: ".1s" }}>
        <header className="mb-3 flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="text-[13px] font-semibold tracking-wide text-[var(--text)]">
            Semana del {weekLabel(weekStart)}
          </h2>
          {week !== null && (
            <div className="flex items-center gap-2">
              <Badge className="border border-[var(--accent)] text-[var(--accent-700)]">
                {WEEK_STATE_LABEL[week.state]}
              </Badge>
              <span className="text-[11px] uppercase tracking-[.12em] text-[var(--neutral-700)]">
                {week.agents.length} agentes · franja de {week.slot_minutes} min ·{" "}
                {week.operating_start}–{week.operating_end}
              </span>
              {/* La semana ya se ve (viene de la caché) y además se está pidiendo la versión nueva. */}
              {isRevalidating && (
                <span
                  role="status"
                  className="flex items-center gap-1.5 text-[11px] uppercase tracking-[.12em] text-[var(--accent-700)]"
                >
                  <Spinner />
                  Actualizando…
                </span>
              )}
              {canEdit && dirtyDayKeys.size > 0 && (
                <>
                  <Badge className="border border-[var(--accent-800)] text-[var(--accent-800)]">
                    {dirtyDayKeys.size} {dirtyDayKeys.size === 1 ? "día" : "días"} sin guardar
                    {hiddenDirtyCount > 0 && ` · ${hiddenDirtyCount} fuera de la vista`}
                  </Badge>
                  <button
                    type="button"
                    onClick={discardWeek}
                    className="text-[11px] uppercase tracking-[.12em] text-[var(--accent-700)] underline"
                  >
                    Descartar borrador
                  </button>
                </>
              )}
              {canEdit && (
                <button
                  type="button"
                  onClick={() => setCopyOpen(true)}
                  className="h-[26px] border border-[var(--accent)] px-3 text-[11px] uppercase tracking-[.12em] text-[var(--accent-700)] hover:bg-[var(--accent-100)]"
                >
                  Copiar una semana
                </button>
              )}
              {canEdit && week.state === "draft" && (
                <button
                  type="button"
                  onClick={() => void publish(weekStart)}
                  disabled={dirtyDayKeys.size > 0 || publishState.status === "submitting"}
                  title={
                    dirtyDayKeys.size > 0
                      ? "Guardá o descartá los cambios pendientes antes de publicar: se publica lo que está en el servidor, no lo que estás editando"
                      : undefined
                  }
                  className="h-[26px] border border-[var(--accent)] px-3 text-[11px] uppercase tracking-[.12em] text-[var(--accent-700)] hover:bg-[var(--accent-100)] disabled:opacity-45"
                >
                  {publishState.status === "submitting" ? "Publicando…" : "Publicar la semana"}
                </button>
              )}
            </div>
          )}
        </header>

        {state.status === "loading" && (
          <OpsSkeleton rows={10} label="Cargando la programación de la semana…" />
        )}

        {state.status === "error" && <ErrorState message={state.error.message} onRetry={refresh} />}

        {/* Falló la revalidación, pero lo que está en pantalla sigue siendo válido: se avisa sin
            tirarlo. */}
        {revalidateError !== null && (
          <p className="mb-3 text-[12px] text-[var(--accent-800)]">
            No se pudo actualizar la semana: {revalidateError.message}
          </p>
        )}

        {/* Errores de escritura: sin "Reintentar", porque reenviar una escritura que pudo haber
            entrado es riesgo de duplicado. El 409 de concurrencia llega acá con su copy. */}
        {saveState.status === "error" && (
          <div className="mb-3">
            <ErrorState message={saveState.error.message} />
          </div>
        )}

        {publishState.status === "error" && (
          <div className="mb-3">
            <ErrorState message={publishState.error.message} />
          </div>
        )}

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
            />

            {misfits > 0 && (
              <p
                role="status"
                className="mb-3 border border-[var(--divider)] bg-[var(--accent-100)] px-3 py-2 text-[12px] text-[var(--text)]"
              >
                {misfits === 1
                  ? "1 fila no calza con las franjas actuales."
                  : `${misfits} filas no calzan con las franjas actuales.`}
                {canEdit && " Aplicales un turno o vacialas para poder guardarlas."}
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
                {...(canEdit ? { renderActions } : {})}
              />
            )}
          </>
        )}
      </section>

      {/* El control de aplicar va debajo de la tabla y solo para quien edita: es una escritura, igual
          que el resto de la columna de borrador. Necesita el día elegido, así que no aparece hasta
          que la semana cargó. */}
      {canEdit && week !== null && date !== null && (
        <ProgramApplyShift
          choices={shiftApply.choices}
          onChoose={shiftApply.setChoice}
          templates={shiftApply.templates}
          templatesLoading={shiftApply.templatesLoading}
          templatesError={shiftApply.templatesError}
          template={shiftApply.template}
          statuses={enabledStatuses}
          blockedBy={shiftApply.blockedBy}
          lastResult={shiftApply.lastResult}
          // Solo a los que se ven: con un filtro puesto, tocar a los demás sería una sorpresa.
          agentCount={rows.length}
          onApplyAll={() => shiftApply.applyToDays(rows.map((row) => row.day))}
        />
      )}

      {/* La leyenda sale en el orden que Planeación configuró en el catálogo (T-026), y no en el que
          vino la respuesta, que cambia entre pedidos.
          La paleta (T-057) y la tabla de cobertura (T-073) todavía no existen; cuando se construyan
          tienen que leer el mismo `sort_order`, porque `engine/coverage.ts` hoy no ordena sus filas
          por él: solo filtra las que suman. */}
      {week !== null && (
        <ProgramCellLegend activities={legendActivities} statuses={statuses} />
      )}

      {coverage !== null && date !== null && (
        <CoverageBlock campaignId={campaignId} date={date} computed={coverage} />
      )}

      <Modal isOpen={isCopyOpen} onClose={() => setCopyOpen(false)}>
        <WeekCopyDialog
          campaignId={campaignId}
          weekStart={weekStart}
          isPublished={week?.state === "published"}
          weeks={weeks}
          onOpenWeek={(target) => {
            setCopyOpen(false);
            onOpenWeek(target);
          }}
          onClose={() => setCopyOpen(false)}
        />
      </Modal>
    </>
  );
}

/**
 * Vista de la sub-pestaña de Programación.
 *
 * La grilla es `ProgramGrid` (T-050). Lo que sigue siendo andamiaje de T-007 es la columna de borrador
 * —la edición por celda es T-057— y el contraste de la cobertura contra `GET /cobertura`.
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

  return (
    <div className="flex flex-col gap-[22px]">
      <OpsPageHeader section={section} />

      <section className="panel anim-up flex flex-wrap items-end gap-4 px-[22px] py-5">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => shiftWeek(-1)}
            disabled={!canGoPrev}
            aria-label="Semana anterior"
            className="h-[38px] w-[38px] text-[var(--accent-700)] hover:bg-[var(--accent-100)] disabled:opacity-45"
          >
            ◀
          </button>
          <span className="min-w-[180px] text-center text-sm">
            {weekStart === null ? "…" : weekLabel(weekStart)}
          </span>
          <button
            type="button"
            onClick={() => shiftWeek(1)}
            disabled={!canGoNext}
            aria-label="Semana siguiente"
            className="h-[38px] w-[38px] text-[var(--accent-700)] hover:bg-[var(--accent-100)] disabled:opacity-45"
          >
            ▶
          </button>
          <button
            type="button"
            onClick={() => setWeek(null)}
            disabled={weekStart === null || weekStart === anchorMonday}
            className="ml-2 h-[38px] border border-[var(--accent)] px-4 text-sm text-[var(--accent-700)] hover:bg-[var(--accent-100)] disabled:opacity-45"
          >
            Esta semana
          </button>
        </div>
      </section>

      {campaignsState.status === "loading" && (
        <div
          role="status"
          className="flex items-center justify-center gap-2 py-9 text-[13px] text-[var(--neutral-700)]"
        >
          <Spinner />
          <span>Consultando GET /campanas…</span>
        </div>
      )}

      {campaignsState.status === "empty" && (
        <EmptyState message="No hay campañas habilitadas: sin eso no hay programación que consultar." />
      )}

      {campaignId !== null && weekStart !== null && (
        <WeekPanel
          campaignId={campaignId}
          weekStart={weekStart}
          weeks={weeks}
          onOpenWeek={openWeek}
          filtersState={filtersState}
        />
      )}
    </div>
  );
}
