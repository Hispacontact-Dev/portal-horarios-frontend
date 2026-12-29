"use client";

import { useEffect, useState } from "react";

import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Spinner } from "@/components/ui/Spinner";
import { Table, Th, TheadRow } from "@/components/ui/Table";
import { useAsyncResource } from "@/lib/hooks/useAsyncResource";
import { cn } from "@/lib/utils/cn";
import { formatDayKey } from "@/lib/utils/date";
import {
  addDays,
  addWeeks,
  datesInRange,
  mondayOf,
  parseISODate,
  toISODate,
  weekdayOf,
} from "@/lib/utils/week";

import { listAbsenceStatuses } from "../api/absenceStatuses";
import { OpsPageHeader } from "../components/layout/OpsPageHeader";
import { dayScheduledHours, weekScheduledHours } from "../engine";
import { useCampaignActivities } from "../hooks/useCampaignActivities";
import { useMySchedule } from "../hooks/useMySchedule";
import { opsCellVisual, type OpsCellVisual } from "../theme/cell";
import type { AbsenceStatus } from "../types/absenceStatus";
import type { Activity } from "../types/activity";
import type { Weekday } from "../types/primitives";
import type { DayProgram, ProgramCellContent, WeekProgram } from "../types/program";
import { opsSectionByKey } from "../utils/sections";

// El mismo rango que la grilla de Planeación. Hacia adelante el agente va a encontrar semanas sin
// publicar —y el 403 se lo dice con su copy—, pero el tope no lo puede fijar el cliente: cuál es la
// última semana publicada lo sabe el backend y no viaja en ninguna respuesta.
const WEEK_RANGE = 8;

const WEEKDAY_LABEL: Record<Weekday, string> = {
  monday: "Lunes",
  tuesday: "Martes",
  wednesday: "Miércoles",
  thursday: "Jueves",
  friday: "Viernes",
  saturday: "Sábado",
  sunday: "Domingo",
};

function weekLabel(weekStart: string): string {
  const end = toISODate(addDays(parseISODate(weekStart), 6));
  return `${formatDayKey(weekStart)} – ${formatDayKey(end)}`;
}

function hours(value: number): string {
  return value.toFixed(1);
}

// El tramo se pinta con el mismo estilo de celda que la grilla (T-009), con el tamaño de una barra
// de una fila: el agente y Planeación tienen que estar mirando el mismo color para la misma
// actividad.
const SEGMENT_CELL_CLASS = "flex h-[22px] items-center px-2 text-[12px] font-medium";

interface SegmentLabel {
  name: string;
  visual: OpsCellVisual;
}

/**
 * El nombre y el color de un tramo, resueltos contra los catálogos.
 *
 * **Si el catálogo no está, cae en el id y sigue.** No es una precaución genérica: mientras el
 * backend no mueva `GET /campanas/{id}/actividades` y `GET /estados-programacion` al guard de
 * consulta, las dos lecturas le responden 403 al agente. Su horario tiene que verse igual —con las
 * horas, que es el dato que vino a buscar— aunque las etiquetas no se puedan resolver: una
 * actividad sin resolver entra con `color: undefined` y la capa de color le da el respaldo neutro.
 */
function segmentLabel(
  content: ProgramCellContent,
  activities: readonly Activity[],
  statuses: readonly AbsenceStatus[],
): SegmentLabel {
  if (content.kind === "activity") {
    const activity = activities.find((it) => it.id === content.activity_id);
    return {
      name: activity?.name ?? content.activity_id,
      visual: opsCellVisual({ kind: "activity", color: activity?.color }),
    };
  }

  const status = statuses.find((it) => it.id === content.status_id);
  // Las ausencias no tienen color en el catálogo (`AbsenceStatus` no declara uno): van en el neutro
  // de la celda con estado.
  return {
    name: status?.name ?? content.status_id,
    visual: opsCellVisual({ kind: "absence" }),
  };
}

interface DayRowProps {
  date: string;
  day: DayProgram | undefined;
  isToday: boolean;
  activities: readonly Activity[];
  statuses: readonly AbsenceStatus[];
}

function DayRow({ date, day, isToday, activities, statuses }: DayRowProps) {
  return (
    <tr className="border-b border-[rgba(29,31,32,.12)]">
      <td className="px-3 py-2 align-top">
        <span className="font-medium">{WEEKDAY_LABEL[weekdayOf(date)]}</span>{" "}
        <span className="text-[12px] text-[var(--neutral-700)]">{formatDayKey(date)}</span>
        {isToday && (
          <Badge className="ml-2 border border-[var(--accent)] text-[var(--accent-700)]">hoy</Badge>
        )}
      </td>

      <td className="px-3 py-2 align-top tabular-nums">
        {day?.shift == null ? (
          <span className="text-[12px] text-[var(--neutral-700)]">Sin turno</span>
        ) : (
          `${day.shift.start} – ${day.shift.end}`
        )}
      </td>

      <td className="px-3 py-2 align-top">
        {day === undefined || day.segments.length === 0 ? (
          <span className="text-[12px] text-[var(--neutral-700)]">—</span>
        ) : (
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            {day.segments.map((segment) => {
              const label = segmentLabel(segment.content, activities, statuses);
              return (
                <span
                  key={`${segment.start}-${segment.end}`}
                  className="flex items-center gap-1.5 text-[13px]"
                >
                  <span className="tabular-nums text-[var(--neutral-700)]">
                    {segment.start}–{segment.end}
                  </span>
                  {/* El color va **detrás** del nombre, no al lado. Antes era una muestra de 10×10
                      porque un color configurable no garantizaba contraste legible; ahora el color
                      del texto lo calcula `textOn` contra ese fondo (T-009), así que el tramo se
                      puede pintar como la celda que es. */}
                  <span
                    className={cn(SEGMENT_CELL_CLASS, label.visual.className)}
                    style={label.visual.style}
                  >
                    {label.name}
                  </span>
                </span>
              );
            })}
          </span>
        )}
      </td>

      <td className="px-3 py-2 text-right align-top tabular-nums">
        {day === undefined ? "0.0" : hours(dayScheduledHours(day))}
      </td>
    </tr>
  );
}

interface MyWeekProps {
  week: WeekProgram;
}

/**
 * Los siete días de la semana propia.
 *
 * Va aparte porque los catálogos de etiquetas se piden con `week.campaign_id`, y ese dato recién
 * existe cuando `/mi-horario` contestó: el agente no puede llamar a `GET /campanas`. Pedirlos desde
 * acá los deja además fuera del camino del 403 de semana sin publicar, donde no hay nada que
 * etiquetar.
 */
function MyWeek({ week }: MyWeekProps) {
  const { activities } = useCampaignActivities(week.campaign_id);
  const { state: statusesState } = useAsyncResource(listAbsenceStatuses, []);
  const statuses =
    statusesState.status === "success" || statusesState.status === "empty"
      ? statusesState.data
      : [];

  // La única fila de la respuesta: `/mi-horario` devuelve el `WeekProgramOut` de siempre con el
  // agente del token. `useMySchedule` ya trató el arreglo vacío como estado vacío.
  const me = week.agents[0];
  if (me === undefined) return null;

  const dates = datesInRange(week.week_start, week.week_end);

  return (
    <>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-3">
        <span className="text-[13px] font-semibold tracking-wide">{me.full_name}</span>
        <span className="text-[11px] uppercase tracking-[.12em] text-[var(--neutral-700)]">
          {hours(weekScheduledHours(me))} horas programadas en la semana
        </span>
      </div>

      <Table>
        <thead>
          <TheadRow>
            <Th>Día</Th>
            <Th className="w-[150px]">Jornada</Th>
            <Th>Tramos</Th>
            <Th className="w-[110px] text-right">Horas</Th>
          </TheadRow>
        </thead>
        <tbody>
          {dates.map((date) => (
            <DayRow
              key={date}
              date={date}
              day={me.days.find((it) => it.date === date)}
              isToday={date === week.server_today}
              activities={activities}
              statuses={statuses}
            />
          ))}
        </tbody>
      </Table>
    </>
  );
}

interface MyWeekPanelProps {
  weekStart: string;
}

function MyWeekPanel({ weekStart }: MyWeekPanelProps) {
  const { state, isRevalidating, revalidateError, refresh } = useMySchedule(weekStart);
  const week = state.status === "success" || state.status === "empty" ? state.data : null;

  return (
    <section className="panel anim-up px-[22px] py-5" style={{ animationDelay: ".1s" }}>
      <header className="mb-3 flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="text-[13px] font-semibold tracking-wide text-[var(--text)]">
          Semana del {weekLabel(weekStart)}
        </h2>
        {isRevalidating && (
          <span
            role="status"
            className="flex items-center gap-1.5 text-[11px] uppercase tracking-[.12em] text-[var(--accent-700)]"
          >
            <Spinner />
            Actualizando…
          </span>
        )}
      </header>

      {state.status === "loading" && (
        <div
          role="status"
          className="flex items-center justify-center gap-2 py-9 text-[13px] text-[var(--neutral-700)]"
        >
          <Spinner />
          <span>Cargando tu horario…</span>
        </div>
      )}

      {/* El 403 de semana sin publicar, el 404 de cuenta sin vincular y el 409 de cuenta vinculada
          dos veces llegan con el copy que les puso `getMySchedule`. Ninguno de los tres se arregla
          reintentando, pero el botón queda: si la semana se publica mientras la pantalla está
          abierta, es la forma de verla sin recargar. */}
      {state.status === "error" && <ErrorState message={state.error.message} onRetry={refresh} />}

      {revalidateError !== null && (
        <p className="mb-3 text-[12px] text-[var(--accent-800)]">
          No se pudo actualizar tu horario: {revalidateError.message}
        </p>
      )}

      {state.status === "empty" && (
        <EmptyState message="Tu semana llegó sin días programados. Si recién te vincularon a un agente, volvé a intentar; si sigue así, avisale a Planeación." />
      )}

      {state.status === "success" && week !== null && <MyWeek week={week} />}
    </section>
  );
}

/**
 * Portal de consulta del agente: su horario publicado y nada más (brief §11, módulo 8).
 *
 * Es de **solo lectura por construcción**, no por configuración: no consume ningún hook de
 * escritura, así que no hay acción que esconder. La matriz de `utils/permissions.ts` le da a
 * `mi-horario` capacidad `read` y el backend no expone escritura en la ruta.
 *
 * Lo que esta pantalla NO pide, a propósito: `GET /campanas` (403 para el agente — su campaña sale
 * de la respuesta de `/mi-horario`) y `GET /agentes` (el maestro trae el `user_id` de todos).
 */
export function MiHorarioView() {
  const section = opsSectionByKey("mi-horario");

  // El lunes se resuelve **después de montar**, igual que en `ProgramacionView`: `new Date()` en el
  // render da un lunes distinto en el servidor y en el navegador si sus zonas no coinciden, y eso es
  // un desajuste de hidratación.
  const [anchorMonday, setAnchorMonday] = useState<string | null>(null);
  const [weekStart, setWeekStart] = useState<string | null>(null);

  useEffect(() => {
    const monday = toISODate(mondayOf(new Date()));
    setAnchorMonday(monday);
    setWeekStart(monday);
  }, []);

  function shiftWeek(weeks: number) {
    setWeekStart((current) =>
      current === null ? current : toISODate(addWeeks(parseISODate(current), weeks)),
    );
  }

  const minWeek =
    anchorMonday === null ? null : toISODate(addWeeks(parseISODate(anchorMonday), -WEEK_RANGE));
  const maxWeek =
    anchorMonday === null ? null : toISODate(addWeeks(parseISODate(anchorMonday), WEEK_RANGE));
  const canGoPrev = weekStart !== null && minWeek !== null && weekStart > minWeek;
  const canGoNext = weekStart !== null && maxWeek !== null && weekStart < maxWeek;

  return (
    <div className="flex flex-col gap-[22px]">
      <OpsPageHeader section={section} />

      <section className="panel anim-up flex flex-wrap items-center gap-1 px-[22px] py-5">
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
          onClick={() => setWeekStart(anchorMonday)}
          disabled={weekStart === null || weekStart === anchorMonday}
          className="ml-2 h-[38px] border border-[var(--accent)] px-4 text-sm text-[var(--accent-700)] hover:bg-[var(--accent-100)] disabled:opacity-45"
        >
          Esta semana
        </button>
      </section>

      {weekStart !== null && <MyWeekPanel weekStart={weekStart} />}
    </div>
  );
}
