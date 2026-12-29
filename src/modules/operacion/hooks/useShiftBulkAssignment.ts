"use client";

import { useEffect, useRef, useState } from "react";

import { classifyError, type ClassifiedError } from "@/lib/api/errors";

import { getWeekProgram } from "../api/program";
import { assignShift } from "../api/shifts";
import type { IsoDate } from "../types/primitives";
import type { ShiftAssignmentResult } from "../types/shift";
import {
  buildBulkAssignmentInput,
  bulkWeekStarts,
  type ShiftBulkAssignmentValues,
  type ShiftPatternGroup,
} from "../utils/shiftBulkAssignment";
import {
  mergeShiftAssignmentResults,
  propagationRangeOf,
} from "../utils/shiftTemplatePropagation";

/**
 * El lote de la asignación masiva (T-037): primero se mira qué semanas se pueden tocar, después se
 * escribe.
 *
 * **La revisión lee el estado de la semana y nada más.** No hay *dry-run* en el backend: lo único
 * que se puede averiguar antes de escribir es si la semana está en construcción o publicada, porque
 * `POST /asignaciones-turno` no lo mira (`ops_schedule_service.assign_shift`) y escribiría sobre una
 * semana ya publicada sin decir nada. Quién queda afuera por inactivo o por descanso recién se sabe
 * al aplicar, por `skipped`, y la pantalla lo dice con esas palabras en vez de prometer una vista
 * previa que el contrato no puede sostener.
 *
 * **El lote es una llamada por jornada del patrón y por semana**, secuencial. Son escrituras sobre
 * los mismos agente-días, así que lo que importa cuando una falla es saber hasta dónde se escribió:
 * se corta en la primera y se informa qué semanas entraron.
 *
 * ```tsx
 * const bulk = useShiftBulkAssignment(campaignId);
 * await bulk.review(values);          // estado de cada semana del rango
 * await bulk.assign(values, groups);  // el lote, ya confirmado
 * ```
 */
export interface ShiftBulkPreview {
  /** Las semanas del rango que están en construcción: las únicas que el lote escribe. */
  draftWeeks: IsoDate[];
  /** Las semanas del rango que ya están publicadas. El lote no las toca. */
  publishedWeeks: IsoDate[];
  /**
   * Cuántas semanas del rango no se pudieron leer.
   *
   * Se informa en vez de tragarse: con una lectura caída no se sabe si esa semana está publicada, y
   * el lote la deja afuera. Mismo criterio que `uncheckedWeeks` en `useShiftTemplatePropagation`.
   */
  uncheckedWeeks: number;
}

export interface ShiftBulkApplied {
  /** Lo que contestaron todas las llamadas, leído como una sola. */
  result: ShiftAssignmentResult;
  /** Las semanas que llegaron a escribirse enteras. */
  appliedWeeks: IsoDate[];
  /** Las semanas que el lote se propuso escribir, para poder decir "3 de 5" cuando se cortó. */
  plannedWeeks: IsoDate[];
}

export interface ShiftBulkAssignmentState {
  /** La revisión está en viaje. */
  isReviewing: boolean;
  /** Lo que dio la última revisión, o `null` si todavía no se revisó nada. */
  preview: ShiftBulkPreview | null;
  /** El lote está en viaje. */
  isAssigning: boolean;
  /** Lo que el lote dejó escrito, o `null` si todavía no se confirmó. */
  applied: ShiftBulkApplied | null;
  /** El error de la última operación, o `null`. */
  error: ClassifiedError | null;
  review: (values: ShiftBulkAssignmentValues) => Promise<void>;
  /** Manda el lote. Devuelve lo escrito, o `undefined` si falló antes de escribir nada. */
  assign: (
    values: ShiftBulkAssignmentValues,
    groups: readonly ShiftPatternGroup[],
  ) => Promise<ShiftBulkApplied | undefined>;
  /** Olvida la revisión: lo que se revisó dejó de ser lo que se va a mandar. */
  reset: () => void;
}

export function useShiftBulkAssignment(campaignId: string): ShiftBulkAssignmentState {
  const [isReviewing, setIsReviewing] = useState(false);
  const [preview, setPreview] = useState<ShiftBulkPreview | null>(null);
  const [isAssigning, setIsAssigning] = useState(false);
  const [applied, setApplied] = useState<ShiftBulkApplied | null>(null);
  const [error, setError] = useState<ClassifiedError | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  // El lote no se puede cancelar a mitad de camino —las escrituras que ya salieron salieron—, pero
  // sí se puede dejar de contar lo que vuelve: cerrar el panel con el lote en vuelo no tiene que
  // terminar en un `setState` sobre un componente desmontado.
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      controllerRef.current?.abort();
    };
  }, []);

  async function review(values: ShiftBulkAssignmentValues): Promise<void> {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setIsReviewing(true);
    setError(null);

    // En paralelo: son lecturas independientes, una por semana del rango. Sin filtrar por agente
    // porque lo único que se mira es `state`, que es de la semana y no de ninguna fila.
    const results = await Promise.allSettled(
      bulkWeekStarts(values.from, values.weeks).map((weekStart) =>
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

    const draftWeeks: IsoDate[] = [];
    const publishedWeeks: IsoDate[] = [];
    let uncheckedWeeks = 0;

    for (const result of results) {
      if (result.status === "rejected") {
        uncheckedWeeks += 1;
        continue;
      }
      if (result.value.state === "draft") {
        draftWeeks.push(result.value.week_start);
      } else {
        publishedWeeks.push(result.value.week_start);
      }
    }

    // Una revisión cancelada no es un resultado: el panel ya se cerró o el alcance cambió.
    if (controller.signal.aborted || !mountedRef.current) return;
    setPreview({ draftWeeks, publishedWeeks, uncheckedWeeks });
    setIsReviewing(false);
  }

  /**
   * Manda una llamada por jornada del patrón y por semana en construcción, en orden y de a una.
   *
   * El orden es semana por semana y, dentro de cada una, jornada por jornada: así una falla a mitad
   * de camino deja semanas enteras escritas y semanas enteras sin tocar, en vez de una semana con
   * medio patrón aplicado, que es lo que no se podría informar ni deshacer a mano.
   */
  async function assign(
    values: ShiftBulkAssignmentValues,
    groups: readonly ShiftPatternGroup[],
  ): Promise<ShiftBulkApplied | undefined> {
    const plannedWeeks = preview?.draftWeeks ?? [];
    // Un reintento sigue por donde se cortó: arranca en las semanas que quedaron pendientes y
    // acumula el informe anterior. Sin esto, reintentar reescribiría las semanas que ya entraron y
    // el informe nuevo taparía los saltados del primer intento, que son los mismos agentes.
    const previous = applied;
    const writtenWeeks = previous?.appliedWeeks ?? [];
    const pendingWeeks = plannedWeeks.filter((week) => !writtenWeeks.includes(week));

    setIsAssigning(true);
    setError(null);

    const results: ShiftAssignmentResult[] = previous === null ? [] : [previous.result];
    const appliedWeeks: IsoDate[] = [...writtenWeeks];

    for (const weekStart of pendingWeeks) {
      // La primera semana arranca en la fecha elegida y no en su lunes: los días del patrón
      // anteriores a esa fecha no se escriben.
      const range = propagationRangeOf(weekStart, values.from);
      try {
        for (const group of groups) {
          results.push(await assignShift(buildBulkAssignmentInput(group, range, values.agentIds)));
        }
        appliedWeeks.push(weekStart);
      } catch (err) {
        const classified = classifyError(err);
        if (!mountedRef.current) return undefined;
        // `null` es un 401 que el chasis ya manejó: no hay nada que mostrar acá.
        setError(classified);
        setIsAssigning(false);
        // Puede haber quedado media semana escrita —la jornada que falló es una del patrón—, y por
        // eso esa semana no entra en `appliedWeeks`: lo que sí entró viaja igual en `result`.
        if (results.length === 0) return undefined;
        // Con `previous` ya había un informe: se devuelve igual, acumulado, aunque este intento no
        // haya llegado a escribir nada.
        const partial = { result: mergeShiftAssignmentResults(results), appliedWeeks, plannedWeeks };
        setApplied(partial);
        return partial;
      }
    }

    if (!mountedRef.current) return undefined;
    const next = { result: mergeShiftAssignmentResults(results), appliedWeeks, plannedWeeks };
    setApplied(next);
    setIsAssigning(false);
    return next;
  }

  function reset() {
    controllerRef.current?.abort();
    setIsReviewing(false);
    setPreview(null);
    setApplied(null);
    setError(null);
  }

  return { isReviewing, preview, isAssigning, applied, error, review, assign, reset };
}
