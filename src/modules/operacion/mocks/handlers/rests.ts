// Mock de `/descansos`. Contrato: `backlog/ANEXO-A-T005-CONTRATO-API.md` §4, Turnos y descansos.

import { addDays, parseISODate, toISODate } from "@/lib/utils/week";

import {
  restAssignmentInputSchema,
  restMoveInputSchema,
  restSchema,
  type Rest,
  type RestsByDay,
} from "../../types/rest";
import { mockError, parseMockBody, route, type OpsMockRequest, type OpsMockRoute } from "../http";
import { recordHistory, requireUsableCampaign, store } from "../store";

const NOT_FOUND = "No hay un descanso asignado para ese agente en esa fecha";

/** El lunes de la semana, exigido por el contrato. Cualquier otro día es un 422 del backend. */
function requireMonday(weekStart: string): Date {
  const date = parseISODate(weekStart);
  if (date.getDay() !== 1) {
    throw mockError(422, `La semana tiene que empezar en lunes y "${weekStart}" no lo es`);
  }
  return date;
}

function requireQuery(request: OpsMockRequest, key: string): string {
  const value = request.query.get(key);
  // `buildQuery` omite los vacíos, así que una clave ausente acá es que la pantalla no la mandó.
  if (value === null) throw mockError(422, `Falta el parámetro obligatorio "${key}"`);
  return value;
}

/**
 * Los agentes que descansan cada día de la semana.
 *
 * Devuelve **los siete días**, también los que no tienen a nadie: la pantalla pinta una columna por
 * día, y una lista que se saltea los días vacíos la obligaría a adivinar qué falta.
 */
function listByDay(request: OpsMockRequest): RestsByDay[] {
  const campaignId = requireQuery(request, "campaign_id");
  const monday = requireMonday(requireQuery(request, "week_start"));

  const { agents, rests } = store();
  requireUsableCampaign(campaignId);

  const agentIdsOfCampaign = new Set(
    agents.filter((agent) => agent.campaign_id === campaignId).map((agent) => agent.id),
  );

  return Array.from({ length: 7 }, (_unused, day) => {
    const date = toISODate(addDays(monday, day));
    return {
      date,
      agent_ids: rests
        .filter((rest) => rest.date === date && agentIdsOfCampaign.has(rest.agent_id))
        .map((rest) => rest.agent_id),
    };
  });
}

// El descanso se registra con un estado del catálogo, así que el estado tiene que existir y estar
// habilitado: registrar un descanso con un estado retirado dejaría un dato que la pantalla no puede
// ni nombrar.
function requireUsableStatus(statusId: string): void {
  const status = store().absenceStatuses.find((it) => it.id === statusId);
  if (status === undefined) throw mockError(422, "El estado de programación no existe");
  if (!status.is_enabled) throw mockError(422, `El estado "${status.name}" está deshabilitado`);
}

function requireActiveAgent(agentId: string): void {
  const agent = store().agents.find((it) => it.id === agentId);
  if (agent === undefined) throw mockError(422, `El agente ${agentId} no existe`);
  if (agent.status === "inactive") {
    throw mockError(422, `El agente ${agent.full_name} está inactivo`);
  }
}

/**
 * Asigna el descanso de un día a uno o varios agentes. Individual y masiva son la misma llamada.
 *
 * La clave es agente + fecha, así que volver a asignar el mismo día reemplaza el estado en vez de
 * duplicar el registro.
 */
function assign(body: unknown): Rest[] {
  const input = parseMockBody(restAssignmentInputSchema, body);
  requireUsableStatus(input.status_id);
  for (const agentId of input.agent_ids) requireActiveAgent(agentId);

  const { rests } = store();
  return input.agent_ids.map((agentId) => {
    const assigned: Rest = { agent_id: agentId, date: input.date, status_id: input.status_id };
    const existing = rests.findIndex(
      (rest) => rest.agent_id === agentId && rest.date === input.date,
    );
    if (existing === -1) rests.push(assigned);
    else rests[existing] = assigned;
    return assigned;
  });
}

/**
 * Cambia con qué estado queda registrado el descanso de un agente-día (de descanso semanal a
 * vacaciones, por ejemplo).
 *
 * No sirve para mover el descanso de día: para eso está `moveRest`.
 */
function updateRest(body: unknown): Rest {
  const input = parseMockBody(restSchema, body);
  requireUsableStatus(input.status_id);

  const { rests } = store();
  const index = rests.findIndex(
    (rest) => rest.agent_id === input.agent_id && rest.date === input.date,
  );
  if (index === -1) throw mockError(404, NOT_FOUND);

  rests[index] = input;
  return input;
}

/** Pasa el descanso a otro día con el estado que tenía, y lo deja en el historial (T-045). */
function moveRest(body: unknown): Rest {
  const input = parseMockBody(restMoveInputSchema, body);
  if (input.new_date === input.date) {
    throw mockError(422, "El día nuevo tiene que ser distinto del actual");
  }
  requireActiveAgent(input.agent_id);

  const { rests } = store();
  const index = rests.findIndex(
    (rest) => rest.agent_id === input.agent_id && rest.date === input.date,
  );
  if (index === -1) throw mockError(404, NOT_FOUND);
  if (rests.some((it) => it.agent_id === input.agent_id && it.date === input.new_date)) {
    throw mockError(409, "El agente ya tiene un descanso asignado en el día nuevo");
  }

  const moved: Rest = { ...rests[index], date: input.new_date };
  rests[index] = moved;
  recordHistory("agent", input.agent_id, "move_rest", [
    { field: "rest", old_value: input.date, new_value: input.new_date },
  ]);
  return moved;
}

/**
 * Quita el descanso de un agente en un día. No devuelve cuerpo: el servicio valida con `z.void()`.
 *
 * El agente-día sin descanso es un 404 y no un 204 silencioso, igual que el backend: quitar algo
 * que no estaba suele ser la pantalla pidiendo sobre un dato viejo, y taparlo lo esconde.
 */
function remove(request: OpsMockRequest): void {
  const agentId = requireQuery(request, "agent_id");
  const date = requireQuery(request, "date");

  const { rests } = store();
  const index = rests.findIndex((rest) => rest.agent_id === agentId && rest.date === date);
  if (index === -1) throw mockError(404, NOT_FOUND);

  rests.splice(index, 1);
}

export const REST_ROUTES: OpsMockRoute[] = [
  route("GET", /^\/descansos$/, (request) => listByDay(request)),
  route("POST", /^\/descansos$/, (request) => assign(request.body)),
  route("PUT", /^\/descansos$/, (request) => updateRest(request.body)),
  route("POST", /^\/descansos\/mover$/, (request) => moveRest(request.body)),
  route("DELETE", /^\/descansos$/, (request) => remove(request)),
];
