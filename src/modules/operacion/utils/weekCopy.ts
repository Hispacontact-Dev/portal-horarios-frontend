// Copiar una semana a otra (T-047): lo elegido en el panel y lo que se manda.
//
// Las reglas de la copia —qué se saltea, dónde cae cada descanso, qué se reemplaza— son del backend,
// que devuelve la revisión con el mismo cálculo con el que escribe. Acá solo está el formulario.

import { addWeeks, parseISODate, toISODate } from "@/lib/utils/week";

import type { IsoDate } from "../types/primitives";
import type {
  RestDateAdjustment,
  WeekCopyCounts,
  WeekCopyInput,
  WeekCopyPart,
} from "../types/weekCopy";
import { agree } from "./format";

export interface WeekCopyValues {
  source: IsoDate;
  target: IsoDate;
  include: Readonly<Record<WeekCopyPart, boolean>>;
  /** Correr los descansos un día. Solo cuenta si se copian. */
  rotateRests: boolean;
}

/**
 * Con qué semanas nace el panel.
 *
 * Mirando una semana en construcción, lo natural es llenarla con la anterior; mirando una publicada,
 * que no se puede tocar, es usarla para armar la que sigue.
 */
export function initialWeekCopyValues(weekStart: IsoDate, isPublished: boolean): WeekCopyValues {
  const shifted = (weeks: number) => toISODate(addWeeks(parseISODate(weekStart), weeks));
  return {
    source: isPublished ? weekStart : shifted(-1),
    target: isPublished ? shifted(1) : weekStart,
    include: { shifts: true, rests: true, activities: true },
    rotateRests: false,
  };
}

/** Por qué todavía no se puede revisar, o `null` si se puede. */
export function weekCopyProblem(values: WeekCopyValues): string | null {
  if (values.source === values.target) {
    return "La semana de destino tiene que ser distinta de la de origen.";
  }
  if (!Object.values(values.include).some(Boolean)) {
    return "Hay que elegir al menos una cosa para copiar.";
  }
  return null;
}

/** Lo elegido, como lo pide el contrato. `replace` y `dry_run` los pone cada etapa. */
export function weekCopyInput(
  campaignId: string,
  values: WeekCopyValues,
  adjustments: readonly RestDateAdjustment[],
): Omit<WeekCopyInput, "replace" | "dry_run"> {
  const parts: WeekCopyPart[] = ["shifts", "rests", "activities"];
  return {
    campaign_id: campaignId,
    source_week_start: values.source,
    target_week_start: values.target,
    include: parts.filter((part) => values.include[part]),
    rest_shift_days: values.include.rests && values.rotateRests ? 1 : 0,
    rest_dates: values.include.rests ? [...adjustments] : [],
  };
}

/** Los ajustes con uno más: el mismo descanso ajustado dos veces se queda con el último. */
export function withRestAdjustment(
  adjustments: readonly RestDateAdjustment[],
  next: RestDateAdjustment,
): RestDateAdjustment[] {
  return [
    ...adjustments.filter(
      (it) => it.agent_id !== next.agent_id || it.source_date !== next.source_date,
    ),
    next,
  ];
}

/** "120 turnos, 14 descansos y 98 días programados". Vacío si no hay nada. */
export function weekCopyCountsLabel(counts: WeekCopyCounts): string {
  const parts = [
    [counts.shifts, "turno", "turnos"],
    [counts.rests, "descanso", "descansos"],
    [counts.day_programs, "día programado", "días programados"],
  ] as const;
  const named = parts
    .filter(([count]) => count > 0)
    .map(([count, singular, plural]) => `${count} ${agree(count, singular, plural)}`);
  if (named.length < 2) return named.join("");
  return `${named.slice(0, -1).join(", ")} y ${named[named.length - 1]}`;
}
