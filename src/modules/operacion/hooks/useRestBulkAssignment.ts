"use client";

import { useEffect, useRef, useState } from "react";

import { classifyError, type ClassifiedError } from "@/lib/api/errors";

import { listAgents } from "../api/agents";
import { getWeekProgram } from "../api/program";
import { assignRests, listRests } from "../api/rests";
import type { IsoDate } from "../types/primitives";
import {
  buildRestBulkInput,
  buildRestBulkPlan,
  type RestBulkPlan,
  type RestBulkValues,
} from "../utils/restBulkAssignment";

/**
 * El lote de descansos (T-044): primero se revisa a quién alcanza, después se escribe.
 *
 * **La revisión vuelve a leer** en vez de usar lo que la pantalla ya tiene: el backend no rechaza un
 * descanso repetido —le reemplaza el estado— ni mira si la semana está publicada, así que lo que
 * protege esos dos casos es esta lectura, y tiene que ser la más nueva posible.
 *
 * **Es una sola escritura.** `POST /descansos` recibe todos los `agent_ids` juntos y valida el lote
 * entero antes de escribir; un 422 no deja nada guardado. Una falla a mitad de la escritura sí puede
 * dejar una parte —el backend confirma agente por agente—, y por eso después de un error no se
 * reintenta a ciegas: se vuelve a revisar, y los que ya quedaron salen como omitidos.
 *
 * ```tsx
 * const bulk = useRestBulkAssignment(campaignId, weekStart);
 * await bulk.review(values);  // quién entra, quién se omite y quién choca
 * await bulk.assign(values);  // el lote, ya confirmado
 * ```
 */
export interface RestBulkPreview {
  plan: RestBulkPlan;
  /** La semana se publicó: el lote no la toca, igual que la asignación individual. */
  isPublished: boolean;
}

export interface RestBulkAssignmentState {
  /** La revisión está en viaje. */
  isReviewing: boolean;
  /** Lo que dio la última revisión, o `null` si no hay ninguna vigente. */
  preview: RestBulkPreview | null;
  /** El lote está en viaje. */
  isAssigning: boolean;
  /** Cuántos descansos confirmó el servidor, o `null` si todavía no se escribió. */
  assignedCount: number | null;
  /** El error de la última revisión, o `null`. */
  reviewError: ClassifiedError | null;
  /** El error del último envío, o `null`. */
  assignError: ClassifiedError | null;
  review: (values: RestBulkValues) => Promise<void>;
  assign: (values: RestBulkValues) => Promise<void>;
  /** Olvida la revisión: lo que se revisó dejó de ser lo que se va a mandar. */
  reset: () => void;
}

export function useRestBulkAssignment(
  campaignId: string,
  weekStart: IsoDate,
): RestBulkAssignmentState {
  const [isReviewing, setIsReviewing] = useState(false);
  const [preview, setPreview] = useState<RestBulkPreview | null>(null);
  const [isAssigning, setIsAssigning] = useState(false);
  const [assignedCount, setAssignedCount] = useState<number | null>(null);
  const [reviewError, setReviewError] = useState<ClassifiedError | null>(null);
  const [assignError, setAssignError] = useState<ClassifiedError | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  // Cerrar el panel con el lote en vuelo no lo cancela, pero tampoco tiene que terminar en un
  // `setState` sobre un componente desmontado. Mismo cuidado que `useShiftBulkAssignment`.
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      controllerRef.current?.abort();
    };
  }, []);

  function reset() {
    controllerRef.current?.abort();
    setIsReviewing(false);
    setPreview(null);
    setAssignedCount(null);
    setReviewError(null);
    setAssignError(null);
  }

  async function review(values: RestBulkValues): Promise<void> {
    reset();
    const controller = new AbortController();
    controllerRef.current = controller;
    setIsReviewing(true);

    try {
      // Las tres o ninguna: sin una de ellas no se sabe quién está activo, quién ya descansa o quién
      // tiene turno, y una vista previa a medias prometería un resultado que no puede sostener.
      const [agents, rests, program] = await Promise.all([
        listAgents({ campaign_id: campaignId, status: null }, controller.signal),
        listRests(campaignId, weekStart, controller.signal),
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
      ]);
      if (controller.signal.aborted) return;
      setPreview({
        plan: buildRestBulkPlan(values, weekStart, agents, rests, program),
        isPublished: program.state === "published",
      });
    } catch (err) {
      if (controller.signal.aborted) return;
      // `null` es un 401 que el chasis ya manejó: no hay nada que mostrar acá.
      setReviewError(classifyError(err));
    }
    setIsReviewing(false);
  }

  async function assign(values: RestBulkValues): Promise<void> {
    if (preview === null || preview.isPublished || preview.plan.assignable.length === 0) return;
    setIsAssigning(true);
    setAssignError(null);

    try {
      const saved = await assignRests(buildRestBulkInput(values, preview.plan));
      if (!mountedRef.current) return;
      setAssignedCount(saved.length);
    } catch (err) {
      if (!mountedRef.current) return;
      setAssignError(classifyError(err));
    }
    setIsAssigning(false);
  }

  return {
    isReviewing,
    preview,
    isAssigning,
    assignedCount,
    reviewError,
    assignError,
    review,
    assign,
    reset,
  };
}
