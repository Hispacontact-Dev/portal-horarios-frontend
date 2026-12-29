// Generador de semanas de ejemplo (T-006): arma la programación de cada agente-día.
//
// Respeta lo que el contrato y el brief ya exigen, porque una fixture que los viole haría pasar por
// buena una pantalla que está mal:
//
//   - nunca una actividad fuera de `allowed_activity_ids` del agente (brief §4);
//   - los tramos caen dentro de la jornada y alineados a `slot_minutes` de la campaña (el backend
//     responde 422 a un tramo desalineado);
//   - el día de descanso es un único tramo de ausencia de día completo, y sin jornada;
//   - `updated_at` en `null` en los días sin programar, que es lo que después se reenvía como
//     `expected_updated_at`.

import { addDays, parseISODate, toISODate } from "@/lib/utils/week";

import type { Activity } from "../../types/activity";
import type { Agent } from "../../types/agent";
import type { Campaign } from "../../types/campaign";
import type { DayProgram, ProgramCellContent, ProgramSegment } from "../../types/program";
import type { Rest } from "../../types/rest";
import type { MockShiftAssignment } from "../assignments";
import type { SeedWeek } from "../seed/weeks";
import { createRandom, hashSeed, type MockRandom } from "./random";

const BREAK_STATUS = "st_break";
const LUNCH_STATUS = "st_almuerzo";

/** Qué proporción de los días con turno quedan sin programar en una semana "sparse". */
const SPARSE_UNPROGRAMMED_RATIO = 0.7;

// Conversión minutos <-> "HH:MM". Privadas del generador a propósito: las utilidades de horas y
// franjas del módulo son de T-010, y adelantarlas acá sería decidir su forma desde una fixture.
function toMinutes(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

function toTime(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  return `${String(hours).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

function allowedActivitiesFor(agent: Agent, activities: readonly Activity[]): Activity[] {
  return activities.filter(
    (activity) =>
      activity.campaign_id === agent.campaign_id &&
      activity.is_enabled &&
      agent.allowed_activity_ids.includes(activity.id),
  );
}

/**
 * Llena la jornada con tramos de actividad separados por un break y un almuerzo.
 *
 * El break y el almuerzo se miden en franjas, no en minutos fijos: un break de 15 minutos sobre
 * franjas de 30 quedaría desalineado y el backend lo rechazaría con un 422.
 */
function fillShift(
  shift: MockShiftAssignment,
  campaign: Campaign,
  allowed: readonly Activity[],
  random: MockRandom,
): ProgramSegment[] {
  const slot = campaign.slot_minutes;
  const start = toMinutes(shift.start);
  const totalSlots = Math.floor((toMinutes(shift.end) - start) / slot);
  if (totalSlots <= 0 || allowed.length === 0) return [];

  const segments: ProgramSegment[] = [];
  let cursor = start;

  const push = (slots: number, content: ProgramCellContent): void => {
    if (slots <= 0) return;
    const next = cursor + slots * slot;
    segments.push({ start: toTime(cursor), end: toTime(next), content });
    cursor = next;
  };

  // Una actividad distinta en cada tramo mientras alcance el catálogo del agente: con la misma
  // repetida, la cobertura por actividad sería una sola fila y no probaría nada.
  let offset = random.int(allowed.length);
  const nextActivity = (): ProgramCellContent => {
    const activity = allowed[offset % allowed.length];
    offset += 1;
    return { kind: "activity", activity_id: activity.id };
  };

  const breakSlots = 1;
  const lunchSlots = slot >= 60 ? 1 : 2;

  // Una jornada corta no da para break y almuerzo: queda un solo tramo de actividad.
  if (totalSlots < breakSlots + lunchSlots + 3) {
    push(totalSlots, nextActivity());
    return segments;
  }

  const workSlots = totalSlots - breakSlots - lunchSlots;
  const firstBlock = Math.max(1, Math.round(workSlots * 0.35));
  const secondBlock = Math.max(1, Math.round(workSlots * 0.3));

  push(firstBlock, nextActivity());
  push(breakSlots, { kind: "absence", status_id: BREAK_STATUS });
  push(secondBlock, nextActivity());
  push(lunchSlots, { kind: "absence", status_id: LUNCH_STATUS });
  push(workSlots - firstBlock - secondBlock, nextActivity());

  return segments;
}

interface BuildDayProgramsInput {
  agents: readonly Agent[];
  campaigns: readonly Campaign[];
  activities: readonly Activity[];
  rests: readonly Rest[];
  assignments: readonly MockShiftAssignment[];
  weeks: readonly SeedWeek[];
}

/**
 * La programación de las semanas sembradas, un documento por agente-día.
 *
 * Solo de los agentes activos: la grilla del backend devuelve únicamente activos, y sembrar días de
 * un agente inactivo daría datos que la pantalla real nunca va a recibir.
 */
export function buildSeedDayPrograms(input: BuildDayProgramsInput): DayProgram[] {
  const { agents, campaigns, activities, rests, assignments, weeks } = input;
  const programs: DayProgram[] = [];

  for (const agent of agents) {
    if (agent.status === "inactive") continue;
    const campaign = campaigns.find((it) => it.id === agent.campaign_id);
    if (campaign === undefined) continue;
    const allowed = allowedActivitiesFor(agent, activities);

    for (const week of weeks) {
      const monday = parseISODate(week.week_start);
      // `updated_at` fijo por semana y no `new Date()`: la grilla compara `expected_updated_at` por
      // igualdad exacta, y un valor que cambia en cada recarga haría irreproducible el 409.
      const updatedAt = `${week.week_start}T18:30:00`;
      const random = createRandom(hashSeed(agent.id, week.week_start));

      for (let day = 0; day < 7; day += 1) {
        const date = toISODate(addDays(monday, day));
        const rest = rests.find((it) => it.agent_id === agent.id && it.date === date);

        if (rest !== undefined) {
          // El descanso ocupa el día completo y va sin jornada: no hay turno que cubrir.
          programs.push({
            agent_id: agent.id,
            date,
            shift: null,
            segments: [
              {
                start: campaign.operating_start,
                end: campaign.operating_end,
                content: { kind: "absence", status_id: rest.status_id },
              },
            ],
            updated_at: updatedAt,
          });
          continue;
        }

        const shift = assignments.find((it) => it.agent_id === agent.id && it.date === date);
        if (shift === undefined) {
          // Sin turno asignado no hay jornada ni nada que programar.
          programs.push({ agent_id: agent.id, date, shift: null, segments: [], updated_at: null });
          continue;
        }

        const unprogrammed =
          week.profile === "sparse" && random.next() < SPARSE_UNPROGRAMMED_RATIO;

        programs.push({
          agent_id: agent.id,
          date,
          shift: { start: shift.start, end: shift.end },
          segments: unprogrammed ? [] : fillShift(shift, campaign, allowed, random),
          // Un día con turno pero sin programar no tiene versión guardada que comparar.
          updated_at: unprogrammed ? null : updatedAt,
        });
      }
    }
  }

  return programs;
}
