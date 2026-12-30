// Mock de `/programacion`. Contrato: `backlog/ANEXO-A-T005-CONTRATO-API.md` §4 y §5.

import { addDays, parseISODate, toISODate } from "@/lib/utils/week";

import { isAlignedToSlot } from "../../engine/slots";
import { minutesOf } from "../../engine/time";

import type { Campaign } from "../../types/campaign";
import type { TimeRange } from "../../types/primitives";
import {
  dayProgramSaveInputSchema,
  type AgentWeekProgram,
  type DayProgram,
  type ProgramSegment,
  type WeekProgram,
} from "../../types/program";
import type { MockShiftAssignment } from "../assignments";
import { mockError, parseMockBody, route, type OpsMockRequest, type OpsMockRoute } from "../http";
import { auditOnUpdate, recordHistory, requireUsableCampaign, store } from "../store";
import { publicationOf } from "./publications";

/** El lunes de la semana, exigido por el contrato. */
function requireMonday(weekStart: string): Date {
  const date = parseISODate(weekStart);
  if (date.getDay() !== 1) {
    throw mockError(422, `La semana tiene que empezar en lunes y "${weekStart}" no lo es`);
  }
  return date;
}

// `campaign_id` y `week_start` son obligatorios en el backend aunque `programFiltersSchema` los
// declare `nullable`: sin campaña no hay rango operativo ni franja con que armar las columnas.
// Confirmarlo en el Anexo A es uno de los pedidos abiertos al backend.
function requireQuery(request: OpsMockRequest, key: string): string {
  const value = request.query.get(key);
  if (value === null) throw mockError(422, `Falta el parámetro obligatorio "${key}"`);
  return value;
}

function datesOfWeek(monday: Date): string[] {
  return Array.from({ length: 7 }, (_unused, day) => toISODate(addDays(monday, day)));
}

/**
 * El día de un agente, o el día vacío si no hay nada sembrado.
 *
 * Una semana fuera de las tres sembradas vuelve entera vacía, que es lo correcto: navegar a la
 * semana +6 no tiene por qué inventar programación.
 *
 * **La jornada no sale del día sembrado**: entra por parámetro, derivada de las asignaciones y los
 * descansos que haya ahora en el store, igual que la arma el backend en cada lectura
 * (`get_week_program`). Leerla de `dayPrograms` —que se siembra una vez— dejaba la matriz de T-038
 * mostrando la jornada vieja después de corregir una celda: el `POST` escribe en
 * `shiftAssignments` y nunca en `dayPrograms`, así que la pantalla avisaba que quedó guardado y la
 * celda no cambiaba.
 */
function dayOf(
  agentId: string,
  date: string,
  programs: readonly DayProgram[],
  shift: TimeRange | null,
  restStatusId: string | null,
): DayProgram {
  const found = programs.find((it) => it.agent_id === agentId && it.date === date);
  return {
    agent_id: agentId,
    date,
    shift,
    is_rest: restStatusId !== null,
    rest_status_id: restStatusId,
    segments: found?.segments ?? [],
    updated_at: found?.updated_at ?? null,
  };
}

/**
 * La jornada de un agente-día tal como la lee el backend: la asignación guardada, salvo que ese día
 * tenga descanso.
 *
 * El descanso le gana al turno y lo anula sin borrarlo (`get_week_program`: "el descanso anula la
 * jornada"), que es por qué un día de descanso y un día sin turno llegan los dos como `null`.
 */
function shiftOf(
  agentId: string,
  date: string,
  assignments: readonly MockShiftAssignment[],
  resting: ReadonlyMap<string, string>,
): TimeRange | null {
  if (resting.has(`${agentId}|${date}`)) return null;
  const found = assignments.find((it) => it.agent_id === agentId && it.date === date);
  return found === undefined ? null : { start: found.start, end: found.end };
}

function hasActivity(day: DayProgram, activityId: string): boolean {
  return day.segments.some(
    (segment) => segment.content.kind === "activity" && segment.content.activity_id === activityId,
  );
}

function readWeek(request: OpsMockRequest): WeekProgram {
  const campaignId = requireQuery(request, "campaign_id");
  const weekStart = requireQuery(request, "week_start");
  const monday = requireMonday(weekStart);

  const { campaigns, agents, dayPrograms, shiftAssignments, rests } = store();
  const campaign: Campaign = requireUsableCampaign(campaignId);
  // Agente y fecha en una sola clave, igual que el par con el que el backend identifica el descanso.
  const resting = new Map(rests.map((rest) => [`${rest.agent_id}|${rest.date}`, rest.status_id]));

  const dateFilter = request.query.get("date");
  const agentFilter = request.query.get("agent_id");
  const activityFilter = request.query.get("activity_id");

  const dates = datesOfWeek(monday);
  if (dateFilter !== null && !dates.includes(dateFilter)) {
    throw mockError(422, `La fecha "${dateFilter}" no cae en la semana del ${weekStart}`);
  }
  const visibleDates = dateFilter === null ? dates : [dateFilter];

  // Solo agentes activos: es lo que devuelve el backend. Mostrar inactivos en la grilla daría filas
  // a las que no se les puede programar nada.
  const rows: AgentWeekProgram[] = agents
    .filter(
      (agent) =>
        agent.campaign_id === campaignId &&
        agent.status === "active" &&
        (agentFilter === null || agent.id === agentFilter),
    )
    .map((agent) => ({
      agent_id: agent.id,
      full_name: agent.full_name,
      days: visibleDates.map((date) =>
        dayOf(
          agent.id,
          date,
          dayPrograms,
          shiftOf(agent.id, date, shiftAssignments, resting),
          resting.get(`${agent.id}|${date}`) ?? null,
        ),
      ),
    }))
    // El filtro por actividad recorta las FILAS, no los tramos: la pregunta del brief §8 es quién
    // tiene esa actividad esta semana, y un agente con media jornada escondida sería engañoso.
    .filter(
      (row) =>
        activityFilter === null || row.days.some((day) => hasActivity(day, activityFilter)),
    );

  return {
    week_start: weekStart,
    week_end: toISODate(addDays(monday, 6)),
    server_today: toISODate(new Date()),
    campaign_id: campaignId,
    // El estado sale del store, que es la misma fuente que lee `/semanas`: publicar tiene que
    // cambiar lo que ve la grilla. El backend lo tiene fijo en `"draft"` hasta su etapa 5; acá
    // viaja de verdad para poder construir la grilla de solo lectura antes.
    state: publicationOf(campaignId, weekStart).state,
    operating_start: campaign.operating_start,
    operating_end: campaign.operating_end,
    slot_minutes: campaign.slot_minutes,
    agents: rows,
  };
}

/**
 * Las validaciones de un día que se guarda. Devuelve el motivo del 422, o `null` si está bien.
 *
 * Los tramos se miden contra el **rango operativo de la campaña**, no contra el turno asignado: el
 * backend decidió explícitamente no validar contra el turno (acuerdo de la etapa 4). Validar acá
 * contra la jornada rechazaría guardados que el backend acepta, y la pantalla aprendería una regla
 * que no existe.
 */
function saveRejection(
  segments: readonly ProgramSegment[],
  campaign: Campaign,
  agent: { id: string; full_name: string; allowed_activity_ids: string[] },
): string | null {
  const { activities, absenceStatuses } = store();
  const operatingRange = { start: campaign.operating_start, end: campaign.operating_end };
  const base = minutesOf(campaign.operating_start);
  const operatingEnd = minutesOf(campaign.operating_end);
  let previousEnd = base;

  for (const segment of segments) {
    const start = minutesOf(segment.start);
    const end = minutesOf(segment.end);

    if (end <= start) return `El tramo ${segment.start}-${segment.end} termina antes de empezar`;
    if (start < base || end > operatingEnd) {
      return `El tramo ${segment.start}-${segment.end} se sale del horario de la campaña`;
    }
    if (
      !isAlignedToSlot(segment.start, operatingRange, campaign.slot_minutes) ||
      !isAlignedToSlot(segment.end, operatingRange, campaign.slot_minutes)
    ) {
      return `El tramo ${segment.start}-${segment.end} está desalineado de la franja de ${campaign.slot_minutes} minutos`;
    }
    if (start < previousEnd) return `El tramo ${segment.start}-${segment.end} se solapa con el anterior`;
    previousEnd = end;

    // El contenido se fija en un `const` antes de estrecharlo: TypeScript descarta el
    // estrechamiento de una propiedad al entrar en el callback de `find`, porque no puede saber que
    // nadie la reasignó en el medio. Con un `const` local sí lo conserva.
    const { content } = segment;

    if (content.kind === "activity") {
      const activity = activities.find((it) => it.id === content.activity_id);
      if (activity === undefined || activity.campaign_id !== campaign.id) {
        return `La actividad ${content.activity_id} no es de la campaña`;
      }
      if (!activity.is_enabled) return `La actividad "${activity.name}" está deshabilitada`;
      // Regla del brief §4: no se le puede programar una actividad que no tiene habilitada.
      if (!agent.allowed_activity_ids.includes(content.activity_id)) {
        return `La actividad "${activity.name}" no está habilitada para ${agent.full_name}`;
      }
    } else {
      const status = absenceStatuses.find((it) => it.id === content.status_id);
      if (status === undefined) return `El estado ${content.status_id} no existe`;
      if (!status.is_enabled) return `El estado "${status.name}" está deshabilitado`;
    }
  }

  return null;
}

/**
 * Guarda el día completo de un agente. La unidad de escritura es el agente-día, en lote (C-01).
 *
 * `expected_updated_at` se compara por **igualdad exacta**, incluido el `null` de un día sin
 * programación: si no coincide, alguien más tocó ese día y el guardado es un 409.
 */
function saveDay(body: unknown): DayProgram {
  const input = parseMockBody(dayProgramSaveInputSchema, body);
  const { agents, campaigns, dayPrograms, shiftAssignments, rests } = store();

  const agent = agents.find((it) => it.id === input.agent_id);
  if (agent === undefined) throw mockError(422, `El agente ${input.agent_id} no existe`);
  if (agent.status === "inactive") {
    throw mockError(422, `El agente ${agent.full_name} está inactivo`);
  }
  const campaign: Campaign = requireUsableCampaign(agent.campaign_id);

  const index = dayPrograms.findIndex(
    (it) => it.agent_id === input.agent_id && it.date === input.date,
  );
  const current = index === -1 ? null : dayPrograms[index];
  const storedUpdatedAt = current?.updated_at ?? null;

  if (input.expected_updated_at !== storedUpdatedAt) {
    throw mockError(409, "Este día fue modificado por otra persona");
  }

  const rejection = saveRejection(input.segments, campaign, agent);
  if (rejection !== null) throw mockError(422, rejection);

  const shift =
    current?.shift ??
    shiftAssignments
      .filter((it) => it.agent_id === input.agent_id && it.date === input.date)
      .map((it) => ({ start: it.start, end: it.end }))[0] ??
    null;

  const rest = rests.find((it) => it.agent_id === input.agent_id && it.date === input.date);
  const saved: DayProgram = {
    agent_id: input.agent_id,
    date: input.date,
    shift,
    is_rest: rest !== undefined,
    rest_status_id: rest?.status_id ?? null,
    segments: input.segments,
    updated_at: auditOnUpdate().updated_at,
  };

  if (index === -1) dayPrograms.push(saved);
  else dayPrograms[index] = saved;

  // `entity_id` compuesto "agente:fecha": la entidad más fina del historial es el agente-día, no la
  // celda (C-04). Los `changes` van sin valores por lo mismo.
  recordHistory("day_program", `${input.agent_id}:${input.date}`, "save_day_program", [
    { field: "segments", old_value: null, new_value: null },
  ]);

  return saved;
}

export const PROGRAM_ROUTES: OpsMockRoute[] = [
  route("GET", /^\/programacion$/, (request) => readWeek(request)),
  route("PUT", /^\/programacion\/guardar$/, (request) => saveDay(request.body)),
];
