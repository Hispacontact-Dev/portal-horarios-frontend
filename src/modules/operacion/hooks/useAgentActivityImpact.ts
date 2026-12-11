"use client";

import { useEffect, useRef, useState } from "react";

import { addWeeks, mondayOf, toISODate } from "@/lib/utils/week";

import { getWeekProgram } from "../api/program";
import { weekActivityImpact, type WeekActivityImpact } from "../engine/impact";
import type { IsoDate } from "../types/primitives";

/**
 * Cuántas semanas hacia adelante se revisan, además de la semana en curso.
 *
 * **El tope lo pone el cliente porque nadie más puede.** El backend no expone ni una lista de
 * semanas ni sus estados: `GET /programacion` y `GET /semanas` contestan de una semana a la vez. Es
 * la misma razón por la que `useWeekNavigation` define su propio `range`. Cinco semanas —la actual
 * más cuatro— es la ventana acordada para T-016: cubre lo que Planeación tiene en construcción sin
 * convertir un guardado en una ráfaga de peticiones.
 */
export const IMPACT_WEEKS_AHEAD = 4;

export interface AgentActivityImpact {
  /** Las semanas en construcción donde la actividad quitada ya está programada. */
  weeks: WeekActivityImpact[];
  /**
   * Cuántas semanas de la ventana no se pudieron leer.
   *
   * Se informa en vez de tragarse: con una lectura caída, "no hay impacto" sería una afirmación que
   * no se puede sostener, y la decisión de guardar igual es de quien está mirando la pantalla.
   */
  uncheckedWeeks: number;
}

export interface AgentActivityImpactState {
  isChecking: boolean;
  /** El último resultado, o `null` si todavía no se revisó nada. */
  impact: AgentActivityImpact | null;
  /** Revisa la ventana y devuelve el resultado, además de dejarlo en el estado. */
  check: (removedActivityIds: readonly string[]) => Promise<AgentActivityImpact>;
  /** Olvida el último resultado: lo que se revisó dejó de ser lo que se va a guardar. */
  reset: () => void;
}

const NO_IMPACT: AgentActivityImpact = { weeks: [], uncheckedWeeks: 0 };

/** Los lunes de la ventana, desde el de hoy. */
function impactWeekStarts(): IsoDate[] {
  // `addWeeks` no muta su argumento, así que el mismo lunes sirve de ancla para toda la ventana.
  const monday = mondayOf(new Date());
  const starts: IsoDate[] = [];
  for (let offset = 0; offset <= IMPACT_WEEKS_AHEAD; offset += 1) {
    starts.push(toISODate(addWeeks(monday, offset)));
  }
  return starts;
}

/**
 * Qué se rompe si la edición le quita actividades a un agente (T-016, segundo punto del desglose).
 *
 * Pide la ventana de semanas en paralelo, filtrando por agente —`GET /programacion` acepta
 * `agent_id`—, y se queda con las semanas en construcción donde la actividad quitada aparece
 * programada. **Una sola petición por semana**: el estado de la semana viaja en la misma respuesta,
 * así que no hace falta preguntarle aparte a `GET /semanas`, y filtrar por actividad en la consulta
 * obligaría a una petición por actividad quitada en vez de una por semana.
 *
 * Se dispara al guardar y no en cada clic: son cinco lecturas, y mientras se está marcando y
 * desmarcando la selección todavía no es una decisión.
 */
export function useAgentActivityImpact(
  campaignId: string,
  agentId: string,
): AgentActivityImpactState {
  const [isChecking, setIsChecking] = useState(false);
  const [impact, setImpact] = useState<AgentActivityImpact | null>(null);
  const controllerRef = useRef<AbortController | null>(null);

  // Cerrar el formulario a mitad de la revisión cancela las lecturas en vuelo, igual que hace
  // `useAsyncResource` al desmontarse.
  useEffect(() => () => controllerRef.current?.abort(), []);

  async function check(removedActivityIds: readonly string[]): Promise<AgentActivityImpact> {
    if (removedActivityIds.length === 0) {
      setImpact(NO_IMPACT);
      return NO_IMPACT;
    }

    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setIsChecking(true);

    const results = await Promise.allSettled(
      impactWeekStarts().map((weekStart) =>
        getWeekProgram(
          {
            campaign_id: campaignId,
            week_start: weekStart,
            date: null,
            agent_id: agentId,
            activity_id: null,
          },
          controller.signal,
        ),
      ),
    );

    const weeks: WeekActivityImpact[] = [];
    let uncheckedWeeks = 0;

    for (const result of results) {
      if (result.status === "rejected") {
        uncheckedWeeks += 1;
        continue;
      }
      const found = weekActivityImpact(result.value, agentId, removedActivityIds);
      if (found !== null) weeks.push(found);
    }

    const next: AgentActivityImpact = { weeks, uncheckedWeeks };
    // Una revisión cancelada no es un resultado: el formulario ya se cerró o la selección cambió.
    if (!controller.signal.aborted) {
      setImpact(next);
      setIsChecking(false);
    }
    return next;
  }

  function reset() {
    controllerRef.current?.abort();
    setIsChecking(false);
    setImpact(null);
  }

  return { isChecking, impact, check, reset };
}
