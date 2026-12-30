"use client";

import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Spinner } from "@/components/ui/Spinner";
import { Table, Th, TheadRow } from "@/components/ui/Table";
import { useAsyncResource } from "@/lib/hooks/useAsyncResource";
import { datesInRange, weekdayOf } from "@/lib/utils/week";

import { listAbsenceStatuses } from "../api/absenceStatuses";
import { OpsPageHeader } from "../components/layout/OpsPageHeader";
import { ActivityChip, resolveCellLabel } from "../components/shared/ActivityChip";
import { OpsSkeleton } from "../components/shared/OpsSkeleton";
import { RestDayChip } from "../components/shared/RestDayChip";
import { WeekSelector } from "../components/shared/WeekSelector";
import { DAYS_PER_WEEK, dayScheduledHours, weekDatesOf, weekScheduledHours } from "../engine";
import { useCampaignActivities } from "../hooks/useCampaignActivities";
import { useMySchedule } from "../hooks/useMySchedule";
import { useWeekNavigation } from "../hooks/useWeekNavigation";
import { formatDateRangeLabel, formatOpsDate } from "../utils/format";
import type { AbsenceStatus } from "../types/absenceStatus";
import type { Activity } from "../types/activity";
import type { Weekday } from "../types/primitives";
import type { DayProgram, WeekProgram } from "../types/program";
import { opsSectionByKey } from "../utils/sections";

// El mismo rango que la grilla de Planeación. Por qué lo fija el cliente está en
// `useWeekNavigation`, que es quien lo aplica.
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

function hours(value: number): string {
  return value.toFixed(1);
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
        <span className="text-[12px] text-[var(--neutral-700)]">{formatOpsDate(date)}</span>
        {isToday && (
          <Badge className="ml-2 border border-[var(--accent)] text-[var(--accent-700)]">hoy</Badge>
        )}
      </td>

      <td className="px-3 py-2 align-top tabular-nums">
        {day?.shift == null ? (
          <span className="text-[12px] text-[var(--neutral-700)]">
            {day?.is_rest === true ? "Día completo" : "Sin turno"}
          </span>
        ) : (
          `${day.shift.start} – ${day.shift.end}`
        )}
      </td>

      <td className="px-3 py-2 align-top">
        {/* El descanso antes que los tramos: el día puede conservar lo que tenía programado, y
            mostrárselo al agente le diría que trabaja el día que descansa. */}
        {day?.is_rest === true ? (
          <span className="flex">
            <RestDayChip day={day} statuses={statuses} />
          </span>
        ) : day === undefined || day.segments.length === 0 ? (
          <span className="text-[12px] text-[var(--neutral-700)]">—</span>
        ) : (
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            {day.segments.map((segment) => {
              const label = resolveCellLabel(segment.content, activities, statuses);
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
                  <ActivityChip label={label.name} visual={label.visual} size="row" />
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
          Semana del {formatDateRangeLabel(weekStart, weekDatesOf(weekStart)[DAYS_PER_WEEK - 1])}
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

      {/* Siete filas: los siete días que va a traer la semana. */}
      {state.status === "loading" && <OpsSkeleton rows={7} label="Cargando tu horario…" />}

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

  // La resolución del lunes y los límites viven en el hook: el `weekStart` es lo que esta pantalla
  // necesita para pedir el horario, y el markup de la navegación es de `WeekSelector`.
  const week = useWeekNavigation({ range: WEEK_RANGE });

  return (
    <div className="flex flex-col gap-[22px]">
      <OpsPageHeader section={section} />

      <WeekSelector navigation={week} className="panel anim-up px-[22px] py-5" />

      {week.weekStart !== null && <MyWeekPanel weekStart={week.weekStart} />}
    </div>
  );
}
