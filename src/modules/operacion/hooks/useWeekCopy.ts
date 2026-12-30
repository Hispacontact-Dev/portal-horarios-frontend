"use client";

import { useEffect, useRef, useState } from "react";

import { classifyError, type ClassifiedError } from "@/lib/api/errors";

import { copyWeek } from "../api/publications";
import { useOpsData } from "../store/OpsDataProvider";
import { weekKey } from "../store/keys";
import type { IsoDate } from "../types/primitives";
import type { RestDateAdjustment, WeekCopyResult } from "../types/weekCopy";
import { weekCopyInput, withRestAdjustment, type WeekCopyValues } from "../utils/weekCopy";

/**
 * Copiar una semana a otra (T-047): revisar, ajustar descansos y confirmar.
 *
 * **La revisión la hace el backend** (`dry_run`), con el mismo cálculo con el que después escribe. Por
 * eso cada ajuste de un descanso vuelve a pedirla: es lo que dice si el día nuevo tiene turno o si el
 * agente quedaría con dos. Un ajuste rechazado no se guarda, y la revisión anterior sigue en pie.
 */
export interface WeekCopyState {
  /** Hay una revisión o una copia en viaje. */
  isBusy: boolean;
  /** La última revisión buena, o `null`. */
  review: WeekCopyResult | null;
  /** Lo que quedó escrito, o `null` si todavía no se confirmó. */
  result: WeekCopyResult | null;
  error: ClassifiedError | null;
  /** Si esa semana tiene un borrador en esta pantalla: copiar encima lo dejaría viejo. */
  hasUnsavedChanges: (weekStart: IsoDate) => boolean;
  requestReview: (values: WeekCopyValues) => Promise<void>;
  adjustRest: (values: WeekCopyValues, adjustment: RestDateAdjustment) => Promise<void>;
  confirm: (values: WeekCopyValues, replace: boolean) => Promise<void>;
  /** Vuelve al formulario: olvida la revisión y los ajustes. */
  reset: () => void;
}

export function useWeekCopy(campaignId: string): WeekCopyState {
  const { state: data, dispatch } = useOpsData();
  const [isBusy, setIsBusy] = useState(false);
  const [review, setReview] = useState<WeekCopyResult | null>(null);
  const [result, setResult] = useState<WeekCopyResult | null>(null);
  const [error, setError] = useState<ClassifiedError | null>(null);
  const [adjustments, setAdjustments] = useState<readonly RestDateAdjustment[]>([]);
  // Cerrar el panel con la copia en vuelo no la cancela, pero tampoco tiene que terminar en un
  // `setState` sobre un componente desmontado. Mismo cuidado que `useRestBulkAssignment`.
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  function hasUnsavedChanges(weekStart: IsoDate): boolean {
    const key = weekKey({
      campaign_id: campaignId,
      week_start: weekStart,
      date: null,
      agent_id: null,
      activity_id: null,
    });
    return Object.keys(data.drafts[key]?.days ?? {}).length > 0;
  }

  /** Corre una llamada y devuelve su respuesta, o `null` si falló: el error queda en el estado. */
  async function run(call: () => Promise<WeekCopyResult>): Promise<WeekCopyResult | null> {
    setIsBusy(true);
    setError(null);
    try {
      return await call();
    } catch (err) {
      if (mountedRef.current) setError(classifyError(err));
      return null;
    } finally {
      if (mountedRef.current) setIsBusy(false);
    }
  }

  async function reviewWith(
    values: WeekCopyValues,
    next: readonly RestDateAdjustment[],
  ): Promise<void> {
    const reviewed = await run(() =>
      copyWeek({ ...weekCopyInput(campaignId, values, next), replace: false, dry_run: true }),
    );
    if (reviewed === null || !mountedRef.current) return;
    setAdjustments(next);
    setReview(reviewed);
  }

  async function confirm(values: WeekCopyValues, replace: boolean): Promise<void> {
    const copied = await run(() =>
      copyWeek({ ...weekCopyInput(campaignId, values, adjustments), replace, dry_run: false }),
    );
    if (copied === null) return;
    // Aunque el panel ya se haya cerrado: la semana de destino cambió, y con ella los turnos, los
    // descansos y la cobertura que la caché tuviera.
    dispatch({ type: "cache/invalidate", campaignId });
    if (mountedRef.current) setResult(copied);
  }

  return {
    isBusy,
    review,
    result,
    error,
    hasUnsavedChanges,
    requestReview: (values) => reviewWith(values, []),
    adjustRest: (values, adjustment) =>
      reviewWith(values, withRestAdjustment(adjustments, adjustment)),
    confirm,
    reset: () => {
      setReview(null);
      setError(null);
      setAdjustments([]);
    },
  };
}
