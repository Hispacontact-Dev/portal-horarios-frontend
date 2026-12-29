// Mock de `/campanas/{id}/actividades`. Contrato: `backlog/ANEXO-A-T005-CONTRATO-API.md` §4.

import {
  activityCreateSchema,
  activityUpdateSchema,
  type Activity,
} from "../../types/activity";
import { mockError, parseMockBody, route, type OpsMockRoute } from "../http";
import {
  assertUniqueName,
  auditOnCreate,
  auditOnUpdate,
  findOr404,
  nextId,
  replace,
  requireUsableCampaign,
  store,
} from "../store";

const DUPLICATE_NAME = "Ya existe una actividad con ese nombre en la campaña";
const NOT_FOUND = "La actividad no existe";

// La actividad existe dentro de su campaña, así que lo primero es que la campaña de la ruta sirva:
// pedir las actividades de una campaña inventada es un 422, no una lista vacía.
function activitiesOf(campaignId: string): Activity[] {
  const { activities } = store();
  requireUsableCampaign(campaignId);
  return activities.filter((activity) => activity.campaign_id === campaignId);
}

function create(campaignId: string, body: unknown): Activity {
  const input = parseMockBody(activityCreateSchema, body);
  const { activities } = store();
  requireUsableCampaign(campaignId);

  // Dos fuentes del mismo id que no coinciden es un 422, no un criterio a elegir: el backend
  // decidió que gana ninguno y lo rechaza.
  if (input.campaign_id !== campaignId) {
    throw mockError(422, "La campaña del cuerpo no coincide con la de la ruta");
  }

  // El nombre es único dentro de la campaña, no en todo el catálogo: dos campañas pueden tener su
  // propia actividad "Chat".
  assertUniqueName(activitiesOf(campaignId), input.name, DUPLICATE_NAME);

  const created: Activity = { id: nextId("act"), ...input, is_enabled: true, ...auditOnCreate() };
  activities.push(created);
  return created;
}

function update(campaignId: string, activityId: string, body: unknown): Activity {
  const input = parseMockBody(activityUpdateSchema, body);
  const { activities } = store();
  // Se busca dentro de la campaña de la ruta: una actividad de otra campaña, por ese camino, no
  // existe. `activityUpdateSchema` tampoco admite `campaign_id`, así que moverla no es posible.
  const current = findOr404(activitiesOf(campaignId), activityId, NOT_FOUND);

  if (input.name !== undefined) {
    assertUniqueName(activitiesOf(campaignId), input.name, DUPLICATE_NAME, activityId);
  }

  return replace(activities, { ...current, ...input, ...auditOnUpdate() });
}

// Retirar una actividad del catálogo solo da vuelta la bandera: ni las celdas ya programadas con
// ella ni las `allowed_activity_ids` de los agentes se tocan, igual que en el backend
// (`ops_catalog_service._set_enabled`). Lo que cambia es que deja de ofrecerse.
function setEnabled(campaignId: string, activityId: string, isEnabled: boolean): Activity {
  const { activities } = store();
  const current = findOr404(activitiesOf(campaignId), activityId, NOT_FOUND);
  if (current.is_enabled === isEnabled) return current;

  return replace(activities, { ...current, is_enabled: isEnabled, ...auditOnUpdate() });
}

export const ACTIVITY_ROUTES: OpsMockRoute[] = [
  route("GET", /^\/campanas\/([^/]+)\/actividades$/, (request) => activitiesOf(request.params[0])),
  route("POST", /^\/campanas\/([^/]+)\/actividades$/, (request) =>
    create(request.params[0], request.body),
  ),
  route("PUT", /^\/campanas\/([^/]+)\/actividades\/([^/]+)$/, (request) =>
    update(request.params[0], request.params[1], request.body),
  ),
  route("PATCH", /^\/campanas\/([^/]+)\/actividades\/([^/]+)\/disable$/, (request) =>
    setEnabled(request.params[0], request.params[1], false),
  ),
  route("PATCH", /^\/campanas\/([^/]+)\/actividades\/([^/]+)\/enable$/, (request) =>
    setEnabled(request.params[0], request.params[1], true),
  ),
];
