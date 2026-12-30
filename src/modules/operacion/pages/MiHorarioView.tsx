"use client";

import { useEffect, useRef } from "react";

import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Spinner } from "@/components/ui/Spinner";
import { useAsyncResource } from "@/lib/hooks/useAsyncResource";
import { cn } from "@/lib/utils/cn";
import { datesInRange, weekdayOf } from "@/lib/utils/week";

import { listAbsenceStatuses } from "../api/absenceStatuses";
import { OpsPageHeader } from "../components/layout/OpsPageHeader";
import { resolveCellLabel } from "../components/shared/ActivityChip";
import { OpsSkeleton } from "../components/shared/OpsSkeleton";
import { RestDayChip } from "../components/shared/RestDayChip";
import { WeekSelector } from "../components/shared/WeekSelector";
import { dayScheduledHours, weekScheduledHours } from "../engine";
import { useCampaignActivities } from "../hooks/useCampaignActivities";
import { useMySchedule } from "../hooks/useMySchedule";
import { useWeekNavigation } from "../hooks/useWeekNavigation";
import { formatOpsDate } from "../utils/format";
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

interface DayCardProps {
  date: string;
  day: DayProgram | undefined;
  isToday: boolean;
  activities: readonly Activity[];
  statuses: readonly AbsenceStatus[];
}

/**
 * Un día, con sus tramos de arriba hacia abajo en el orden en que pasan.
 *
 * En una pantalla ancha son siete columnas; en el teléfono, una debajo de la otra. Es la única pantalla
 * del módulo que se mira desde ahí.
 */
function DayCard({ date, day, isToday, activities, statuses }: DayCardProps) {
  const isRest = day?.is_rest === true;
  const ref = useRef<HTMLLIElement>(null);
  // Apilados, hoy puede quedar varias pantallas más abajo. Al lado de los demás ya está a la vista.
  useEffect(() => {
    if (isToday && !window.matchMedia("(min-width: 1024px)").matches) {
      ref.current?.scrollIntoView({ block: "start" });
    }
  }, [isToday]);
  const segments = isRest || day === undefined ? [] : day.segments;

  return (
    <li
      ref={ref}
      aria-current={isToday ? "date" : undefined}
      className={cn(
        "flex flex-col border bg-[var(--bg)]",
        isToday ? "border-[var(--accent)]" : "border-[var(--divider)]",
      )}
    >
      <header
        className={cn(
          "flex items-baseline justify-between gap-2 px-2.5 py-2 text-[13px]",
          isToday
            ? "bg-[var(--accent-800)] text-[var(--bg)]"
            : "border-b border-[var(--divider)] text-[var(--text)]",
        )}
      >
        <span className="font-semibold">
          {WEEKDAY_LABEL[weekdayOf(date)]} {formatOpsDate(date).slice(0, 5)}
        </span>
        {isToday && <span className="text-[12px]">Hoy</span>}
      </header>

      <div className="flex flex-1 flex-col gap-1 p-2">
        <p className="flex items-baseline justify-between gap-2 text-[13px] tabular-nums">
          {isRest ? (
            <RestDayChip day={day} statuses={statuses} />
          ) : day?.shift == null ? (
            <span className="text-[var(--neutral-700)]">Sin turno</span>
          ) : (
            <span className="font-semibold">
              {day.shift.start}–{day.shift.end}
            </span>
          )}
          {day !== undefined && dayScheduledHours(day) > 0 && (
            <span className="text-[12px] text-[var(--neutral-700)]">
              {hours(dayScheduledHours(day))} h
            </span>
          )}
        </p>

        {!isRest && day?.shift != null && segments.length === 0 && (
          <p className="text-[12px] text-[var(--neutral-700)]">Sin actividades asignadas</p>
        )}

        <ul className="flex flex-col gap-1">
          {segments.map((segment) => {
            const label = resolveCellLabel(segment.content, activities, statuses);
            return (
              <li
                key={`${segment.start}-${segment.end}`}
                style={label.visual.style}
                className={cn("px-2 py-1 text-[12px] leading-tight", label.visual.className)}
              >
                <span className="block tabular-nums">
                  {segment.start}–{segment.end}
                </span>
                <span className="font-semibold">{label.name}</span>
              </li>
            );
          })}
        </ul>
      </div>
    </li>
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
      <p className="text-[13px] text-[var(--text)]">
        <span className="font-semibold">{me.full_name}</span> · {hours(weekScheduledHours(me))} horas
        en la semana
      </p>

      <ul className="grid grid-cols-1 gap-2 lg:grid-cols-7">
        {dates.map((date) => (
          <DayCard
            key={date}
            date={date}
            day={me.days.find((it) => it.date === date)}
            isToday={date === week.server_today}
            activities={activities}
            statuses={statuses}
          />
        ))}
      </ul>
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
    <>
      {isRevalidating && (
        <p
          role="status"
          className="flex items-center gap-1.5 text-[12px] text-[var(--neutral-700)]"
        >
          <Spinner />
          Actualizando…
        </p>
      )}

      {/* Siete filas: los siete días que va a traer la semana. */}
      {state.status === "loading" && <OpsSkeleton rows={7} label="Cargando tu horario…" />}

      {/* El 403 de semana sin publicar, el 404 de cuenta sin vincular y el 409 de cuenta vinculada
          dos veces llegan con el copy que les puso `getMySchedule`. Ninguno de los tres se arregla
          reintentando, pero el botón queda: si la semana se publica mientras la pantalla está
          abierta, es la forma de verla sin recargar. */}
      {state.status === "error" && <ErrorState message={state.error.message} onRetry={refresh} />}

      {revalidateError !== null && (
        <p className="text-[12px] text-[var(--accent-800)]">
          No se pudo actualizar tu horario: {revalidateError.message}
        </p>
      )}

      {state.status === "empty" && (
        <EmptyState message="Tu semana llegó sin días programados. Si recién te vincularon a un agente, volvé a intentar; si sigue así, avisale a Planeación." />
      )}

      {state.status === "success" && week !== null && <MyWeek week={week} />}
    </>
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
    <div className="flex flex-col gap-3">
      <OpsPageHeader
        section={section}
        action={
          <div className="w-full sm:w-auto sm:flex-1">
            <WeekSelector navigation={week} />
          </div>
        }
      />

      {week.weekStart !== null && <MyWeekPanel weekStart={week.weekStart} />}
    </div>
  );
}
