// Mock de `/agentes`. Contrato: `backlog/ANEXO-A-T005-CONTRATO-API.md` §4, Agentes.

import { z } from "zod";

import {
  agentBulkRowSchema,
  agentCreateSchema,
  agentStatusSchema,
  agentUpdateSchema,
  type Agent,
  type AgentBulkResult,
  type AgentBulkSkipped,
} from "../../types/agent";
import { mockError, parseMockBody, route, type OpsMockRequest, type OpsMockRoute } from "../http";
import {
  auditOnCreate,
  auditOnUpdate,
  findOr404,
  nextId,
  replace,
  requireUsableCampaign,
  store,
} from "../store";

const NOT_FOUND = "El agente no existe";
const DUPLICATE_NAME = "Ya existe un agente con ese nombre en la campaña";

// El cuerpo del lote va envuelto en `rows`, igual que lo manda el servicio.
const bulkBodySchema = z.object({ rows: z.array(agentBulkRowSchema) });

function list(request: OpsMockRequest): Agent[] {
  const { agents } = store();
  const campaignId = request.query.get("campaign_id");
  const status = request.query.get("status");

  // Un estado que no está en la enumeración es un 422, no una lista vacía: con FastAPI el valor
  // ni llega al handler. Devolver vacío taparía un filtro mal armado por la pantalla.
  if (status !== null && !agentStatusSchema.options.includes(status as never)) {
    throw mockError(422, `El estado "${status}" no existe`);
  }

  // Una clave ausente es "sin filtro" (`buildQuery` ya omite `null`), así que `null` acá no filtra.
  return agents.filter(
    (agent) =>
      (campaignId === null || agent.campaign_id === campaignId) &&
      (status === null || agent.status === status),
  );
}

// El nombre es único dentro de la campaña: dos campañas pueden tener un tocayo. No se puede usar
// `assertUniqueName` porque la unicidad no es sobre `name` ni sobre toda la colección.
function assertNameFreeInCampaign(campaignId: string, fullName: string, ignoreId?: string): void {
  const comparable = fullName.trim().toLocaleLowerCase("es");
  const taken = store().agents.some(
    (agent) =>
      agent.id !== ignoreId &&
      agent.campaign_id === campaignId &&
      agent.full_name.trim().toLocaleLowerCase("es") === comparable,
  );
  if (taken) throw mockError(409, DUPLICATE_NAME);
}

/**
 * Por qué una fila del lote no se puede dar de alta, o `null` si está bien.
 *
 * Son los mismos motivos que el backend reporta, y se devuelven como texto porque es lo que la
 * persona va a leer al lado del número de fila.
 */
function rejectionReason(row: { campaign_id: string; full_name: string; allowed_activity_ids: string[] }): string | null {
  const { campaigns, activities } = store();

  if (!campaigns.some((campaign) => campaign.id === row.campaign_id)) {
    return "La campaña no existe";
  }

  // Una actividad de otra campaña dejaría al agente con algo que no se le puede programar nunca.
  const foreign = row.allowed_activity_ids.find(
    (activityId) =>
      !activities.some(
        (activity) => activity.id === activityId && activity.campaign_id === row.campaign_id,
      ),
  );
  if (foreign !== undefined) return `La actividad ${foreign} no es de la campaña`;

  const comparable = row.full_name.trim().toLocaleLowerCase("es");
  const duplicated = store().agents.some(
    (agent) =>
      agent.campaign_id === row.campaign_id &&
      agent.full_name.trim().toLocaleLowerCase("es") === comparable,
  );
  if (duplicated) return DUPLICATE_NAME;

  return null;
}

function create(body: unknown): Agent {
  const input = parseMockBody(agentCreateSchema, body);
  const { campaigns, agents } = store();
  requireUsableCampaign(input.campaign_id);
  assertNameFreeInCampaign(input.campaign_id, input.full_name);

  // El alta no recibe `status`: un agente nace activo y se inactiva después (brief §4).
  const created: Agent = { id: nextId("ag"), ...input, status: "active", ...auditOnCreate() };
  agents.push(created);
  return created;
}

function update(agentId: string, body: unknown): Agent {
  const input = parseMockBody(agentUpdateSchema, body);
  const { agents } = store();
  const current = findOr404(agents, agentId, NOT_FOUND);

  // La unicidad se valida contra el estado final: si la edición cambia de campaña y de nombre a la
  // vez, lo que importa es el par resultante.
  const campaignId = input.campaign_id ?? current.campaign_id;
  const fullName = input.full_name ?? current.full_name;
  assertNameFreeInCampaign(campaignId, fullName, agentId);

  return replace(agents, { ...current, ...input, ...auditOnUpdate() });
}

/**
 * Cargue masivo. **No es todo o nada**: devuelve lo que entró y lo que se saltó con su motivo.
 *
 * Las filas se procesan en orden y cada alta se ve en la validación de la siguiente, así que dos
 * filas con el mismo nombre dan una creada y una saltada — que es lo que pasaría contra el backend.
 */
function bulkCreate(body: unknown): AgentBulkResult {
  const { rows } = parseMockBody(bulkBodySchema, body);
  const created: Agent[] = [];
  const skipped: AgentBulkSkipped[] = [];

  for (const row of rows) {
    const reason = rejectionReason(row);
    if (reason !== null) {
      skipped.push({ row_number: row.row_number, reason });
      continue;
    }

    const { row_number: _rowNumber, ...input } = row;
    const agent: Agent = { id: nextId("ag"), ...input, status: "active", ...auditOnCreate() };
    store().agents.push(agent);
    created.push(agent);
  }

  return { created, skipped };
}

export const AGENT_ROUTES: OpsMockRoute[] = [
  route("GET", /^\/agentes$/, (request) => list(request)),
  route("POST", /^\/agentes$/, (request) => create(request.body)),
  // Antes de `/agentes/{id}`: una ruta literal nunca puede quedar detrás de una con parámetro que
  // también la capture.
  route("POST", /^\/agentes\/carga-masiva$/, (request) => bulkCreate(request.body)),
  route("GET", /^\/agentes\/([^/]+)$/, (request) =>
    findOr404(store().agents, request.params[0], NOT_FOUND),
  ),
  route("PUT", /^\/agentes\/([^/]+)$/, (request) => update(request.params[0], request.body)),
];
