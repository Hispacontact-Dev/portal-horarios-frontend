"use client";

import { useCallback, useMemo } from "react";

import type { ClassifiedError } from "@/lib/api/errors";
import { useAsyncResource } from "@/lib/hooks/useAsyncResource";

import { listRests } from "../api/rests";
import type { IsoDate } from "../types/primitives";

/**
 * Los días que un agente descansa en una semana (T-040).
 *
 * Es lo que deja avisar **antes** de asignar un turno sobre un día de descanso. Hoy eso se descubre
 * recién al leer la respuesta: `assign_shift` saltea esos días y los informa en `skipped` con su
 * motivo, así que el turno se manda, el servidor contesta 200 y lo que vuelve es un día que no se
 * escribió. El descanso le gana al turno (brief §7) y esa regla no se discute: lo que faltaba era
 * decirla antes del envío.
 *
 * **Lee la semana entera y filtra acá.** `GET /descansos` es semanal y por campaña —no hay consulta
 * por agente—, así que de la respuesta se queda con las fechas de este agente.
 *
 * ```tsx
 * const rests = useAgentRestDays(agent.campaign_id, week.weekStart, agent.id);
 * ```
 */
export interface AgentRestDaysState {
  /** Las fechas en las que descansa, en el orden en que llegaron. */
  dates: readonly IsoDate[];
  /**
   * La lectura está en viaje.
   *
   * Importa para el aviso: mientras no llegó, no se puede afirmar que el agente no descanse ningún
   * día marcado, y callar sería afirmarlo.
   */
  isLoading: boolean;
  /** No se pudieron leer, así que el aviso previo no se puede dar. */
  error: ClassifiedError | null;
}

export function useAgentRestDays(
  campaignId: string,
  weekStart: string | null,
  agentId: string,
): AgentRestDaysState {
  const rests = useAsyncResource(
    useCallback(
      // Sin semana resuelta no hay nada que pedir: el selector la resuelve después de montar, y una
      // consulta con `week_start` vacío sería una petición que ya se sabe que no sirve.
      (signal: AbortSignal) =>
        weekStart === null ? Promise.resolve([]) : listRests(campaignId, weekStart, signal),
      [campaignId, weekStart],
    ),
    [campaignId, weekStart],
    // Una semana en la que nadie descansa no es un vacío que haya que mostrar. Mismo criterio que
    // `useShiftMatrix`, que lee lo mismo.
    { isEmpty: () => false },
  );

  const data = rests.state.status === "error" ? null : rests.state.data;

  const dates = useMemo(() => {
    if (data === null || weekStart === null) return [];
    // `useAsyncResource` conserva los datos de la clave anterior mientras pide la nueva, y los
    // descansos de otra semana son fechas que no están en ésta: avisarían de días que el agente no
    // descansa. Se comprueba contra el lunes porque la respuesta trae los siete días, también los
    // vacíos. Mismo cuidado que `useShiftMatrix`.
    if (data.length > 0 && !data.some((it) => it.date === weekStart)) return [];
    return data.filter((day) => day.agent_ids.includes(agentId)).map((day) => day.date);
  }, [data, weekStart, agentId]);

  return {
    dates,
    isLoading: weekStart !== null && rests.state.status === "loading",
    error: rests.state.status === "error" ? rests.state.error : null,
  };
}
