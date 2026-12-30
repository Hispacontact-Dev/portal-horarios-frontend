"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { classifyError, type ClassifiedError } from "@/lib/api/errors";

import { listAgents } from "../api/agents";
import { getWeekProgram } from "../api/program";
import { assignRests, listRests, moveRest } from "../api/rests";
import type { IsoDate } from "../types/primitives";
import { buildRestBulkInput, buildRestBulkPlan, type RestBulkPlan } from "../utils/restBulkAssignment";
import { restKey } from "../utils/restMatrix";

/**
 * Escribir descansos desde la matriz: a un agente, a varios (T-043 y T-044) o de un día a otro (T-045).
 *
 * **Varios guardados pueden ir a la vez**: asignar es un clic por agente, y esperar la vuelta de cada
 * uno frenaría a quien recorre la lista. La semana se vuelve a leer una sola vez, cuando no queda
 * ninguno en viaje.
 *
 * **El lote vuelve a leer antes de escribir** en vez de usar lo que la pantalla ya tiene: el backend no
 * rechaza un descanso repetido —le reemplaza el estado— ni mira si la semana está publicada, así que lo
 * que protege esos dos casos es esa lectura.
 */
export interface UseRestAssignmentOptions {
  campaignId: string;
  weekStart: IsoDate;
  /** Los descansos que se están mostrando: cuando cambian, lo guardado ya se ve en ellos. */
  loaded: unknown;
  /**
   * Se llama cuando lo guardado terminó de entrar. De acá cuelga que la pantalla quede al día: el
   * descanso anula la jornada de ese día, así que cambia también lo que muestra la grilla.
   */
  onSaved: () => void;
}

export interface RestAssignmentState {
  /** Los agente-día que se están guardando, con el estado elegido, para mostrarlos sin esperar. */
  pending: ReadonlyMap<string, string>;
  error: ClassifiedError | null;
  assign: (agentId: string, date: IsoDate, statusId: string) => Promise<boolean>;
  /** Devuelve a quiénes alcanzó y a quiénes no, o `null` si no se escribió. */
  assignMany: (
    agentIds: readonly string[],
    date: IsoDate,
    statusId: string,
  ) => Promise<RestBulkPlan | null>;
  /** Mueve el descanso conservando el estado con el que estaba registrado. */
  move: (agentId: string, from: IsoDate, to: IsoDate, statusId: string) => Promise<boolean>;
}

const PUBLISHED_ERROR: ClassifiedError = {
  kind: "conflict",
  message: "La semana se publicó mientras tanto: ya no se pueden asignar descansos desde acá.",
};

export function useRestAssignment({
  campaignId,
  weekStart,
  loaded,
  onSaved,
}: UseRestAssignmentOptions): RestAssignmentState {
  const [pending, setPending] = useState<ReadonlyMap<string, string>>(new Map());
  const [error, setError] = useState<ClassifiedError | null>(null);
  const inFlightRef = useRef(0);
  const settledRef = useRef(new Set<string>());
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const forget = useCallback((keys: Iterable<string>) => {
    setPending((current) => {
      const next = new Map(current);
      for (const key of keys) next.delete(key);
      return next;
    });
  }, []);

  // Lo guardado se sigue mostrando hasta que llega la lectura que ya lo trae: sacarlo antes haría
  // parpadear la celda.
  useEffect(() => {
    forget(settledRef.current);
    settledRef.current = new Set();
  }, [loaded, forget]);

  /** Una escritura sobre esas celdas. `null` si falló. */
  const run = useCallback(
    async <T,>(keys: readonly string[], statusId: string, write: () => Promise<T>) => {
      setError(null);
      setPending((current) => new Map([...current, ...keys.map((key) => [key, statusId] as const)]));
      inFlightRef.current += 1;
      let result: T | null = null;
      try {
        result = await write();
      } catch (err) {
        if (mountedRef.current) setError(classifyError(err));
      }
      inFlightRef.current -= 1;
      if (!mountedRef.current) return result;

      if (result === null) forget(keys);
      else keys.forEach((key) => settledRef.current.add(key));
      if (inFlightRef.current === 0) onSaved();
      return result;
    },
    [forget, onSaved],
  );

  const assign = useCallback(
    async (agentId: string, date: IsoDate, statusId: string) =>
      (await run([restKey(agentId, date)], statusId, () =>
        assignRests({ agent_ids: [agentId], date, status_id: statusId }),
      )) !== null,
    [run],
  );

  const move = useCallback(
    async (agentId: string, from: IsoDate, to: IsoDate, statusId: string) =>
      (await run([restKey(agentId, to)], statusId, () =>
        moveRest({ agent_id: agentId, date: from, new_date: to }),
      )) !== null,
    [run],
  );

  const assignMany = useCallback(
    async (agentIds: readonly string[], date: IsoDate, statusId: string) => {
      const values = { agentIds, date, statusId };
      const outcome = await run([], statusId, async () => {
        const [agents, rests, program] = await Promise.all([
          listAgents({ campaign_id: campaignId, status: null }),
          listRests(campaignId, weekStart),
          getWeekProgram({
            campaign_id: campaignId,
            week_start: weekStart,
            date: null,
            agent_id: null,
            activity_id: null,
          }),
        ]);
        if (program.state === "published") return "published" as const;

        const plan = buildRestBulkPlan(values, weekStart, agents, rests, program);
        // Una sola llamada: el backend valida el lote entero antes de escribir.
        if (plan.assignable.length > 0) await assignRests(buildRestBulkInput(values, plan));
        return plan;
      });
      if (outcome === "published") {
        setError(PUBLISHED_ERROR);
        return null;
      }
      return outcome;
    },
    [run, campaignId, weekStart],
  );

  return { pending, error, assign, assignMany, move };
}
