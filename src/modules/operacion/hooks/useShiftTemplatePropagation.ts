"use client";

import { useEffect, useRef, useState } from "react";

import { classifyError, type ClassifiedError } from "@/lib/api/errors";

import { getWeekProgram } from "../api/program";
import { assignShift } from "../api/shifts";
import type { IsoDate } from "../types/primitives";
import type { ShiftAssignmentResult } from "../types/shift";
import {
  mergeShiftAssignmentResults,
  propagationRangeOf,
  propagationWeekStarts,
  summarizePropagation,
  weekShiftPropagation,
  type ShiftPropagationSummary,
  type ShiftPropagationTarget,
  type WeekShiftPropagation,
} from "../utils/shiftTemplatePropagation";

/**
 * La propagación controlada de T-035: primero se mira qué alcanza, después se escribe.
 *
 * **Son dos lecturas y una escritura, en ese orden, y ninguna sola alcanza.** `GET /programacion`
 * contesta de a una semana, así que la vista previa es una lectura por semana de la ventana; el lote
 * es una llamada a `POST /asignaciones-turno` por semana **en construcción**, para no pisar una
 * publicada que haya caído en el medio del rango (ver `propagationRangeOf`).
 *
 * **No escribe la plantilla.** Eso es `useShiftTemplateForm`: quien orquesta las dos cosas es el
 * formulario, que guarda la plantilla y recién entonces propaga. Separadas, el alcance "solo el
 * turno" es exactamente un `PUT` y nada más.
 *
 * ```tsx
 * const propagation = useShiftTemplatePropagation(campaignId);
 * await propagation.review(target);   // vista previa
 * await propagation.propagate(id, target);  // el lote, ya confirmado
 * ```
 */
export interface ShiftPropagationPreview {
  /** Las semanas en construcción con algo que tocar, en orden. */
  weeks: WeekShiftPropagation[];
  summary: ShiftPropagationSummary;
  /** Las semanas de la ventana que ya están publicadas: el lote no las toca. */
  publishedWeeks: IsoDate[];
  /**
   * Cuántas semanas de la ventana no se pudieron leer.
   *
   * Se informa en vez de tragarse: con una lectura caída, "no hay más impacto" sería una afirmación
   * que no se puede sostener, y la decisión de confirmar igual es de quien está mirando la pantalla.
   * Mismo criterio que `uncheckedWeeks` en `useAgentActivityImpact`.
   */
  uncheckedWeeks: number;
  /**
   * Cuántos de los agentes elegidos no aparecieron en ninguna semana leída.
   *
   * Pasa con un agente de otra campaña o sin programación en la ventana. No es un error —el lote lo
   * va a intentar igual y el backend dirá si lo saltea y por qué—, pero sí es algo que la vista
   * previa no puede mostrar, y callarlo haría leer "no pasa nada" donde en realidad es "no se sabe".
   */
  missingAgents: number;
}

export interface ShiftPropagationApplied {
  /** Lo que contestaron las llamadas, leído como una sola. */
  result: ShiftAssignmentResult;
  /** Las semanas que llegaron a escribirse. */
  appliedWeeks: IsoDate[];
}

export interface ShiftTemplatePropagationState {
  /** La vista previa está en viaje. */
  isReviewing: boolean;
  /** El resultado de la última revisión, o `null` si todavía no se revisó nada. */
  preview: ShiftPropagationPreview | null;
  /** El lote está en viaje. */
  isPropagating: boolean;
  /** Lo que el lote dejó escrito, o `null` si todavía no se confirmó. */
  applied: ShiftPropagationApplied | null;
  /** El error de la última operación, o `null`. */
  error: ClassifiedError | null;
  review: (target: ShiftPropagationTarget) => Promise<void>;
  /** Manda el lote. Devuelve lo escrito, o `undefined` si falló antes de escribir nada. */
  propagate: (
    templateId: string,
    target: ShiftPropagationTarget,
  ) => Promise<ShiftPropagationApplied | undefined>;
  /** Olvida la revisión: lo que se revisó dejó de ser lo que se va a guardar. */
  reset: () => void;
}

export function useShiftTemplatePropagation(campaignId: string): ShiftTemplatePropagationState {
  const [isReviewing, setIsReviewing] = useState(false);
  const [preview, setPreview] = useState<ShiftPropagationPreview | null>(null);
  const [isPropagating, setIsPropagating] = useState(false);
  const [applied, setApplied] = useState<ShiftPropagationApplied | null>(null);
  const [error, setError] = useState<ClassifiedError | null>(null);
  const controllerRef = useRef<AbortController | null>(null);

  // Cerrar el formulario a mitad de la revisión cancela las lecturas en vuelo, igual que hace
  // `useAsyncResource` al desmontarse.
  useEffect(() => () => controllerRef.current?.abort(), []);

  async function review(target: ShiftPropagationTarget): Promise<void> {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setIsReviewing(true);
    setError(null);

    // En paralelo y sin filtrar por agente: el filtro de `GET /programacion` toma un solo
    // `agent_id`, así que filtrar obligaría a una petición por agente elegido en vez de una por
    // semana. La selección se cruza acá, con la respuesta ya en la mano.
    const results = await Promise.allSettled(
      propagationWeekStarts(target.from).map((weekStart) =>
        getWeekProgram(
          {
            campaign_id: campaignId,
            week_start: weekStart,
            date: null,
            agent_id: null,
            activity_id: null,
          },
          controller.signal,
        ),
      ),
    );

    const weeks: WeekShiftPropagation[] = [];
    const publishedWeeks: IsoDate[] = [];
    let uncheckedWeeks = 0;

    for (const result of results) {
      if (result.status === "rejected") {
        uncheckedWeeks += 1;
        continue;
      }
      // El estado se mira acá y no adentro del cálculo puro porque son dos "nada que hacer"
      // distintos: una semana publicada queda afuera del lote y hay que decirlo, y una semana en
      // construcción sin nada que tocar no se nombra.
      if (result.value.state !== "draft") {
        publishedWeeks.push(result.value.week_start);
        continue;
      }
      const found = weekShiftPropagation(result.value, target);
      if (found !== null) weeks.push(found);
    }

    const summary = summarizePropagation(weeks);
    const next: ShiftPropagationPreview = {
      weeks,
      summary,
      publishedWeeks,
      uncheckedWeeks,
      missingAgents: target.agentIds.length - summary.agentCount,
    };

    // Una revisión cancelada no es un resultado: el formulario ya se cerró o el alcance cambió.
    if (!controller.signal.aborted) {
      setPreview(next);
      setIsReviewing(false);
    }
  }

  /**
   * Manda una llamada por semana en construcción, en orden y de a una.
   *
   * **Secuencial y no en paralelo**: son escrituras sobre los mismos agente-días, y si una falla, lo
   * que importa es saber hasta dónde se escribió. Por eso se corta en la primera que falla y se
   * informa qué semanas quedaron aplicadas en vez de dejar cinco escrituras a medio camino sin
   * poder decir cuáles entraron.
   */
  async function propagate(
    templateId: string,
    target: ShiftPropagationTarget,
  ): Promise<ShiftPropagationApplied | undefined> {
    const weeks = preview?.weeks ?? [];
    setIsPropagating(true);
    setError(null);

    const results: ShiftAssignmentResult[] = [];
    const appliedWeeks: IsoDate[] = [];

    for (const week of weeks) {
      const range = propagationRangeOf(week.weekStart, target.from);
      try {
        results.push(
          await assignShift({
            agent_ids: [...target.agentIds],
            template_id: templateId,
            start: target.start,
            end: target.end,
            weekdays: [...target.weekdays],
            start_date: range.startDate,
            end_date: range.endDate,
          }),
        );
        appliedWeeks.push(week.weekStart);
      } catch (err) {
        const classified = classifyError(err);
        // `null` es un 401 ya manejado por el chasis o un aborto: no hay nada que mostrar acá.
        setError(classified);
        setIsPropagating(false);
        if (appliedWeeks.length === 0) return undefined;
        const partial = { result: mergeShiftAssignmentResults(results), appliedWeeks };
        setApplied(partial);
        return partial;
      }
    }

    const next = { result: mergeShiftAssignmentResults(results), appliedWeeks };
    setApplied(next);
    setIsPropagating(false);
    return next;
  }

  function reset() {
    controllerRef.current?.abort();
    setIsReviewing(false);
    setPreview(null);
    setApplied(null);
    setError(null);
  }

  return {
    isReviewing,
    preview,
    isPropagating,
    applied,
    error,
    review,
    propagate,
    reset,
  };
}
