// FIXTURE — plantillas de turno y turnos asignados de ejemplo (T-006).
//
// La plantilla guarda `start` / `end` / `weekdays`: no tiene tramos, así que un turno partido no se
// puede expresar y acá no se finge que sí. Lo que se asigna por agente-día es la jornada misma
// —entrada y salida—, no una referencia a la plantilla: es como lo guarda el backend en
// `ops_shift_assignments`, y es lo que permite modificar un turno sin reconstruir la programación
// (brief §6).

import { addDays, parseISODate, toISODate } from "@/lib/utils/week";

import type { Agent } from "../../types/agent";
import type { Campaign } from "../../types/campaign";
import type { Rest } from "../../types/rest";
import type { Weekday } from "../../types/primitives";
import type { ShiftBreak, ShiftTemplate } from "../../types/shift";
import type { MockShiftAssignment } from "../assignments";
import type { SeedWeek } from "./weeks";

const CREATED_AT = "2026-11-03T08:30:00";
const CREATED_BY = "u_planeacion";

const WEEKDAYS: Weekday[] = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
];

const WORKWEEK: Weekday[] = WEEKDAYS.slice(0, 5);
const WEEKEND: Weekday[] = WEEKDAYS.slice(5);

/** El día de la semana de una fecha, con el vocabulario del módulo. `getDay()` cuenta del domingo. */
export function weekdayOfDate(date: string): Weekday {
  return WEEKDAYS[(parseISODate(date).getDay() + 6) % 7];
}

interface ShiftTemplateSeed {
  id: string;
  name: string;
  start: string;
  end: string;
  weekdays: Weekday[];
  is_enabled?: boolean;
  /** Sin descansos intradía cuando no se declara, igual que el default del backend. */
  breaks?: ShiftBreak[];
}

const SEEDS: ShiftTemplateSeed[] = [
  {
    id: "sh_manana",
    name: "Mañana",
    start: "07:00",
    end: "15:00",
    weekdays: WORKWEEK,
    // El break de 15 minutos **no** es múltiplo de la franja de 30: es el caso que la grilla tiene
    // que resolver redondeando a la franja que ocupa (T-039), y con descansos de media hora no
    // aparecería nunca.
    breaks: [
      { kind: "break", start: "10:00", duration_minutes: 15 },
      { kind: "lunch", start: "12:00", duration_minutes: 60 },
    ],
  },
  {
    id: "sh_intermedio",
    name: "Intermedio",
    start: "09:00",
    end: "17:00",
    weekdays: WORKWEEK,
    breaks: [{ kind: "lunch", start: "13:00", duration_minutes: 60 }],
  },
  {
    id: "sh_tarde",
    name: "Tarde",
    start: "12:00",
    end: "20:00",
    weekdays: WORKWEEK,
    breaks: [
      { kind: "lunch", start: "15:00", duration_minutes: 60 },
      { kind: "break", start: "18:00", duration_minutes: 30 },
    ],
  },
  // Sin descansos a propósito: aplicarla a la grilla tiene que dar un día de jornada entera sin
  // ausencias, que es el otro caso que la pantalla maneja.
  { id: "sh_fin_semana", name: "Fin de semana", start: "08:00", end: "16:00", weekdays: WEEKEND },
  // Deshabilitada y además fuera del rango operativo de "Soporte Claro" (termina 20:30): sirve para
  // los dos casos que las pantallas tienen que manejar, una plantilla retirada y una que no cabe.
  { id: "sh_nocturno", name: "Nocturno", start: "14:00", end: "22:00", weekdays: WORKWEEK, is_enabled: false },
];

/**
 * La plantilla **como está guardada**, sin el conteo de uso.
 *
 * `agents_using` no se almacena ni acá ni en el backend: se cuenta sobre las asignaciones en cada
 * lectura (`_with_agents_using`). Guardarlo en el store serían dos fuentes de verdad que se
 * contradicen apenas alguien asigne un turno. Los handlers lo agregan al responder, que es
 * exactamente lo que hace el servicio.
 */
export type StoredShiftTemplate = Omit<ShiftTemplate, "agents_using">;

export const SEED_SHIFT_TEMPLATES: StoredShiftTemplate[] = SEEDS.map((seed) => ({
  id: seed.id,
  name: seed.name,
  is_enabled: seed.is_enabled ?? true,
  start: seed.start,
  end: seed.end,
  weekdays: seed.weekdays,
  breaks: seed.breaks ?? [],
  created_at: CREATED_AT,
  created_by: CREATED_BY,
  updated_at: null,
  updated_by: null,
}));

// Las tres de semana rotan entre los agentes para que la cobertura se reparta en el día; una de
// cada cuatro personas cubre además el fin de semana, que es lo que hace que los sábados y domingos
// no queden vacíos.
const WEEKDAY_ROTATION = ["sh_manana", "sh_intermedio", "sh_tarde"];
const WEEKEND_TEMPLATE = "sh_fin_semana";

function templatesFor(index: number): StoredShiftTemplate[] {
  const rotation = SEED_SHIFT_TEMPLATES.find(
    (template) => template.id === WEEKDAY_ROTATION[index % WEEKDAY_ROTATION.length],
  );
  const weekend = SEED_SHIFT_TEMPLATES.find((template) => template.id === WEEKEND_TEMPLATE);
  const assigned = rotation === undefined ? [] : [rotation];
  return index % 4 === 0 && weekend !== undefined ? [...assigned, weekend] : assigned;
}

function fitsCampaign(template: StoredShiftTemplate, campaign: Campaign | undefined): boolean {
  if (campaign === undefined) return false;
  // Las horas son "HH:MM" en 24 horas, así que compararlas como texto da el mismo orden que como
  // tiempo. Un turno que se sale del rango operativo no se puede programar en la grilla.
  return template.start >= campaign.operating_start && template.end <= campaign.operating_end;
}

/**
 * Los turnos asignados de las semanas sembradas.
 *
 * Los días de descanso quedan sin turno: el descanso le gana al turno (regla del backend), y un
 * agente con turno y descanso el mismo día es un dato contradictorio que el backend nunca
 * devolvería.
 */
export function buildSeedShiftAssignments(
  agents: readonly Agent[],
  campaigns: readonly Campaign[],
  rests: readonly Rest[],
  weeks: readonly SeedWeek[],
): MockShiftAssignment[] {
  const assignments: MockShiftAssignment[] = [];
  const restedDays = new Set(rests.map((rest) => `${rest.agent_id}|${rest.date}`));

  agents.forEach((agent, index) => {
    if (agent.status === "inactive") return;
    const campaign = campaigns.find((it) => it.id === agent.campaign_id);
    const templates = templatesFor(index).filter((template) => fitsCampaign(template, campaign));

    for (const week of weeks) {
      const monday = parseISODate(week.week_start);

      for (let day = 0; day < 7; day += 1) {
        const date = toISODate(addDays(monday, day));
        if (restedDays.has(`${agent.id}|${date}`)) continue;

        const template = templates.find((it) => it.weekdays.includes(weekdayOfDate(date)));
        if (template === undefined) continue;

        assignments.push({
          agent_id: agent.id,
          date,
          start: template.start,
          end: template.end,
          // Lo sembrado sale de la biblioteca, así que lleva su plantilla. El turno personalizado
          // —`template_id` en `null`— aparece recién cuando alguien lo carga a medida desde el
          // panel: sembrar uno sería inventar una decisión que nadie tomó.
          template_id: template.id,
        });
      }
    }
  });

  return assignments;
}
