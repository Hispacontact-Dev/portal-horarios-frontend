"use client";

import { useEffect, useRef, useState } from "react";

import { addWeeks, mondayOf, toISODate } from "@/lib/utils/week";

import { getWeekProgram } from "../api/program";
import { weekActivityUsage, type WeekActivityUsage } from "../engine/impact";
import type { IsoDate } from "../types/primitives";
import { IMPACT_WEEKS_AHEAD } from "./useAgentActivityImpact";

/** Lo que una actividad tiene programado en la ventana de semanas que se revisó. */
export interface ActivityUsage {
  /** Las semanas en construcción con al menos una celda, en orden. */
  weeks: WeekActivityUsage[];
  /** Las celdas de toda la ventana. */
  cells: number;
  /**
   * Cuántas semanas de la ventana se pudieron leer.
   *
   * Hace falta para no afirmar de más: con cero semanas leídas, "no hay nada programado" no es un
   * resultado sino una lectura que no pasó, y quien muestra el aviso necesita distinguirlos.
   */
  checkedWeeks: number;
  /**
   * Los agentes distintos de toda la ventana.
   *
   * Se unen los ids en vez de sumar los conteos por semana: el mismo agente programado con la
   * actividad en dos semanas es un agente, no dos.
   */
  agents: number;
  /**
   * Cuántas semanas de la ventana no se pudieron leer.
   *
   * Se informa en vez de tragarse, igual que en `useAgentActivityImpact`: con una lectura caída,
   * "no hay nada programado" sería una afirmación que no se puede sostener, y quien está mirando la
   * pantalla tiene que saber que el conteo quedó incompleto antes de decidir.
   */
  uncheckedWeeks: number;
}

export interface ActivityUsageState {
  isChecking: boolean;
  /** El último resultado, o `null` si todavía no se revisó nada. */
  usage: ActivityUsage | null;
  /**
   * Revisa la ventana para esa actividad y devuelve el resultado, además de dejarlo en el estado.
   *
   * Devuelve `null` si la revisión se canceló —se tocó un campo, o se cerró el diálogo—: una
   * revisión cancelada no es un resultado, y las lecturas abortadas se verían como cinco semanas
   * ilegibles. Quien la haya pedido para decidir algo tiene que no hacer nada con ese `null`.
   */
  check: (activityId: string) => Promise<ActivityUsage | null>;
  /** Olvida el último resultado: lo que se revisó dejó de ser lo que se va a cambiar. */
  reset: () => void;
}

/** Los lunes de la ventana, desde el de hoy. Misma ventana y mismo motivo que T-016. */
function usageWeekStarts(): IsoDate[] {
  const monday = mondayOf(new Date());
  const starts: IsoDate[] = [];
  for (let offset = 0; offset <= IMPACT_WEEKS_AHEAD; offset += 1) {
    starts.push(toISODate(addWeeks(monday, offset)));
  }
  return starts;
}

/**
 * Cuánta programación ya armada toca un cambio de configuración de una actividad (T-029).
 *
 * Sirve a los dos avisos de la tarea —retirarla del catálogo y cambiar si suma en la cobertura—
 * porque la pregunta es la misma: qué hay programado con ella en las semanas que todavía se pueden
 * reacomodar.
 *
 * **Una sola petición por semana.** `GET /programacion` acepta `activity_id` y el backend lo usa
 * para elegir los agentes que la tienen programada esa semana, con sus días completos: el conteo de
 * celdas sale de recorrer esos días, no del largo de la lista. El estado de la semana viaja en la
 * misma respuesta, así que las publicadas se descartan sin preguntarle aparte a `GET /semanas`.
 *
 * **La ventana la pone el cliente porque nadie más puede**: el backend contesta de a una semana. Es
 * la misma de `useAgentActivityImpact` —la actual más cuatro— y se importa de ahí en vez de
 * declararse de nuevo, para que las dos pantallas no se desincronicen.
 *
 * Se dispara cuando la decisión está tomada —al abrir la confirmación, o al guardar—, no mientras se
 * toca el interruptor: son cinco lecturas.
 *
 * ```tsx
 * const usage = useActivityUsage(campaign.id);
 * ```
 */
export function useActivityUsage(campaignId: string): ActivityUsageState {
  const [isChecking, setIsChecking] = useState(false);
  const [usage, setUsage] = useState<ActivityUsage | null>(null);
  const controllerRef = useRef<AbortController | null>(null);

  // Cerrar el diálogo a mitad de la revisión cancela las lecturas en vuelo, igual que hace
  // `useAsyncResource` al desmontarse.
  useEffect(() => () => controllerRef.current?.abort(), []);

  async function check(activityId: string): Promise<ActivityUsage | null> {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setIsChecking(true);

    const results = await Promise.allSettled(
      usageWeekStarts().map((weekStart) =>
        getWeekProgram(
          {
            campaign_id: campaignId,
            week_start: weekStart,
            date: null,
            agent_id: null,
            activity_id: activityId,
          },
          controller.signal,
        ),
      ),
    );

    // Una revisión cancelada no es un resultado: el diálogo ya se cerró, o lo que se iba a guardar
    // cambió. Se sale antes de armar nada, porque las lecturas abortadas rechazan igual que las que
    // fallaron y contarlas diría "cinco semanas ilegibles" de algo que nadie llegó a preguntar.
    if (controller.signal.aborted) return null;

    const weeks: WeekActivityUsage[] = [];
    const agentIds = new Set<string>();
    let cells = 0;
    let checkedWeeks = 0;
    let uncheckedWeeks = 0;

    for (const result of results) {
      if (result.status === "rejected") {
        uncheckedWeeks += 1;
        continue;
      }
      checkedWeeks += 1;
      const found = weekActivityUsage(result.value, activityId);
      if (found === null) continue;
      weeks.push(found);
      cells += found.cells;
      for (const agentId of found.agentIds) agentIds.add(agentId);
    }

    const next: ActivityUsage = {
      weeks,
      cells,
      agents: agentIds.size,
      checkedWeeks,
      uncheckedWeeks,
    };
    setUsage(next);
    setIsChecking(false);
    return next;
  }

  function reset() {
    controllerRef.current?.abort();
    setIsChecking(false);
    setUsage(null);
  }

  return { isChecking, usage, check, reset };
}
