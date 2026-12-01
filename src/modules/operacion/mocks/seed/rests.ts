// FIXTURE — descansos rotativos de ejemplo del módulo de operación (T-006).
//
// El descanso es rotativo (brief §7): no es fijo, cambia de día de una semana a la otra. La fixture
// rota a propósito, porque un descanso siempre en domingo haría pasar por bueno un cálculo que
// ignore la fecha.
//
// Se registra como un estado de programación y ocupa el día completo, así que lleva `status_id` y
// no se contabiliza en la cobertura.

import { addDays, parseISODate, toISODate } from "@/lib/utils/week";

import type { Agent } from "../../types/agent";
import type { Rest } from "../../types/rest";
import type { SeedWeek } from "./weeks";

const WEEKLY_REST_STATUS = "st_descanso";

/** Agentes que descansan cada día. Dos por día, como pide el desglose. */
const RESTS_PER_DAY = 2;

/**
 * Reparte los descansos de la semana entre los agentes activos de cada campaña.
 *
 * El reparto es por campaña y no global: la operación de una campaña no se queda sin gente porque
 * la otra haya consumido los descansos del día.
 */
export function buildSeedRests(agents: readonly Agent[], weeks: readonly SeedWeek[]): Rest[] {
  const rests: Rest[] = [];
  const campaignIds = [...new Set(agents.map((agent) => agent.campaign_id))];

  weeks.forEach((week, weekIndex) => {
    const monday = parseISODate(week.week_start);

    for (const campaignId of campaignIds) {
      const eligible = agents.filter(
        (agent) => agent.campaign_id === campaignId && agent.status === "active",
      );
      if (eligible.length === 0) continue;

      for (let day = 0; day < 7; day += 1) {
        for (let turn = 0; turn < RESTS_PER_DAY; turn += 1) {
          // El corrimiento por semana es lo que hace la rotación: el que descansó el martes de una
          // semana no descansa el martes de la siguiente.
          const offset = weekIndex * RESTS_PER_DAY + day * RESTS_PER_DAY + turn;
          const agent = eligible[offset % eligible.length];
          const date = toISODate(addDays(monday, day));

          // Un agente no puede descansar dos veces el mismo día: con pocos agentes el corrimiento
          // puede dar la misma persona dos veces en el mismo día.
          if (rests.some((rest) => rest.agent_id === agent.id && rest.date === date)) continue;

          rests.push({ agent_id: agent.id, date, status_id: WEEKLY_REST_STATUS });
        }
      }
    }
  });

  return rests;
}
