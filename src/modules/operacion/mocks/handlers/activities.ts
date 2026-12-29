// Mock de `/campanas/{id}/actividades` y de `/plantilla-actividades`. Contrato:
// `backlog/ANEXO-A-T005-CONTRATO-API.md` §4.

import { z } from "zod";

import { sameActivityName } from "../../utils/activityForm";
import {
  activityBulkRowSchema,
  activityCreateSchema,
  activityOrderSchema,
  activityUpdateSchema,
  type Activity,
  type ActivityBulkResult,
  type ActivityTemplateRow,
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
// Los mensajes son los del backend, palabra por palabra (`ops_catalog_service._NOT_FOUND_MESSAGES`
// e `InvalidActivityOrderError`): un error probado contra el mock tiene que leerse igual contra el
// backend real, que es el motivo de que esta carpeta exista.
const CAMPAIGN_NOT_FOUND = "No existe una campaña con ese id";

/**
 * La plantilla inicial del producto, copiada de `ops_catalog_service._ACTIVITY_TEMPLATE`.
 *
 * Es una fixture y por eso vive acá: el backend es el dueño de esta lista y la expone por
 * `GET /plantilla-actividades`. Si allá cambia, acá queda vieja —es el riesgo de todo mock— y lo que
 * lo delata es la vista previa mostrando otra cosa que el backend real.
 */
const ACTIVITY_TEMPLATE: readonly (readonly [string, string])[] = [
  ["WhatsApp", "#16a34a"],
  ["Teléfono", "#2563eb"],
  ["Salientes", "#0ea5e9"],
  ["Envíos", "#f59e0b"],
  ["Pagos", "#a855f7"],
  ["Santos/Trello", "#ef4444"],
  ["Odoo", "#db2777"],
  ["Etiquetas/Otros", "#64748b"],
];

/** La plantilla numerada de corrido, como la devuelve `get_activity_template`. */
function activityTemplate(): ActivityTemplateRow[] {
  return ACTIVITY_TEMPLATE.map(([name, color], sort_order) => ({
    name,
    color,
    counts_for_coverage: true,
    sort_order,
  }));
}

/**
 * Alta en lote del catálogo de una campaña (T-030): da de alta fila por fila, **sin todo o nada**.
 *
 * Replica el reparto del backend (`bulk_create_activities`): la campaña se valida **una vez y antes
 * que las filas** —una campaña que no sirve es el problema del lote entero y vuelve como 422—, y a
 * partir de ahí cada fila se valida con las mismas reglas del alta individual. El nombre repetido
 * —contra lo guardado o contra otra fila del mismo lote, porque las creadas se van sumando al
 * catálogo— sale en `skipped` con 200 y no voltea el resto.
 */
function bulkCreate(campaignId: string, body: unknown): ActivityBulkResult {
  const { rows } = parseMockBody(z.object({ rows: z.array(activityBulkRowSchema) }), body);
  requireUsableCampaign(campaignId);

  const { activities } = store();
  const created: Activity[] = [];
  const skipped: ActivityBulkResult["skipped"] = [];

  for (const row of rows) {
    const name = row.name.trim();
    // La misma regla que el índice único del backend, tomada de donde ya está declarada en vez de
    // escribirla por tercera vez: insensible a mayúsculas y sensible a tildes.
    if (activitiesOf(campaignId).some((it) => sameActivityName(it.name, name))) {
      skipped.push({ row_number: row.row_number, reason: DUPLICATE_NAME });
      continue;
    }

    // Queda numerada a continuación del catálogo y en el orden en que viajó, igual que el alta
    // individual: la fila no manda `sort_order` y lo pone quien guarda.
    const entry: Activity = {
      id: nextId("act"),
      campaign_id: campaignId,
      name,
      color: row.color,
      counts_for_coverage: row.counts_for_coverage,
      sort_order: nextSortOrder(campaignId),
      is_enabled: true,
      ...auditOnCreate(),
    };
    activities.push(entry);
    created.push(entry);
  }

  return { created, skipped };
}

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

  // Nace al final del catálogo de su campaña, igual que en el backend (`_next_sort_order`): el alta
  // no recibe `sort_order`, lo calcula quien guarda.
  const created: Activity = {
    id: nextId("act"),
    ...input,
    sort_order: nextSortOrder(campaignId),
    is_enabled: true,
    ...auditOnCreate(),
  };
  activities.push(created);
  return created;
}

/** El `sort_order` que le toca a una actividad nueva: uno más que el mayor de su campaña. */
function nextSortOrder(campaignId: string): number {
  const current = activitiesOf(campaignId);
  if (current.length === 0) return 0;
  return Math.max(...current.map((activity) => activity.sort_order)) + 1;
}

/**
 * Aplica el orden pedido y devuelve el catálogo completo de la campaña, ya reordenado (T-026).
 *
 * Replica las tres validaciones del backend y **no repara nada en silencio**: completar lo que
 * falta o ignorar lo que sobra dejaría a la pantalla dando por guardado un orden que no es el que
 * muestra. El detalle dice cuáles son, con el mismo formato que `InvalidActivityOrderError`.
 *
 * La campaña tiene que existir, pero **puede estar deshabilitada**: reordenar su catálogo no está
 * prohibido, igual que no lo está editar sus actividades. Por eso acá no se usa
 * `requireUsableCampaign`, que además exige que esté habilitada.
 */
function reorder(campaignId: string, body: unknown): Activity[] {
  const { activity_ids: requested } = parseMockBody(activityOrderSchema, body);
  const state = store();
  findOr404(state.campaigns, campaignId, CAMPAIGN_NOT_FOUND);

  const current = state.activities.filter((activity) => activity.campaign_id === campaignId);
  const byId = new Map(current.map((activity) => [activity.id, activity]));

  const duplicated = [...new Set(requested.filter((id, index) => requested.indexOf(id) !== index))];
  const missing = current.filter((activity) => !requested.includes(activity.id)).map((a) => a.id);
  const extra = [...new Set(requested.filter((id) => !byId.has(id)))];

  if (duplicated.length > 0 || missing.length > 0 || extra.length > 0) {
    const detail = (
      [
        ["repetidas", duplicated.sort()],
        ["faltan", missing.sort()],
        ["sobran", extra.sort()],
      ] as const
    )
      .filter(([, ids]) => ids.length > 0)
      .map(([label, ids]) => `${label}: ${ids.join(", ")}`)
      .join("; ");

    throw mockError(
      422,
      `El orden debe incluir exactamente una vez cada actividad de la campaña (${detail})`,
    );
  }

  // Solo se toca —y solo se audita— la que efectivamente cambió de lugar, como hace
  // `_apply_activity_order`: guardar las once con el mismo `updated_at` diría que se movieron todas.
  requested.forEach((id, position) => {
    const activity = byId.get(id)!;
    if (activity.sort_order === position) return;
    replace(state.activities, { ...activity, sort_order: position, ...auditOnUpdate() });
  });

  return state.activities
    .filter((activity) => activity.campaign_id === campaignId)
    .sort((a, b) => a.sort_order - b.sort_order);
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
  // No cuelga de `/campanas`: la plantilla todavía no pertenece a ninguna, y por eso sus filas van
  // sin `id` y sin `campaign_id`.
  route("GET", /^\/plantilla-actividades$/, () => activityTemplate()),
  // Sale ordenado por `sort_order` y desempata por nombre, igual que el backend
  // (`list_activities` con `sort_keys`): el orden del catálogo es del backend, no de quien pinta.
  route("GET", /^\/campanas\/([^/]+)\/actividades$/, (request) =>
    [...activitiesOf(request.params[0])].sort(
      (a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name, "es"),
    ),
  ),
  route("POST", /^\/campanas\/([^/]+)\/actividades$/, (request) =>
    create(request.params[0], request.body),
  ),
  // El lote de T-030: no choca con el alta de arriba, que cierra el patrón en `actividades$`.
  route("POST", /^\/campanas\/([^/]+)\/actividades\/carga-masiva$/, (request) =>
    bulkCreate(request.params[0], request.body),
  ),
  // Antes que cualquier ruta que capture un id, igual que en el backend: `/orden` no es el id de
  // una actividad, y `mocks/resolve.ts` se queda con el primer patrón que coincide.
  route("PATCH", /^\/campanas\/([^/]+)\/actividades\/orden$/, (request) =>
    reorder(request.params[0], request.body),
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
