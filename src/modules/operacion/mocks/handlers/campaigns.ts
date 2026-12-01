// Mock de `/campanas`. Contrato: `backlog/ANEXO-A-T005-CONTRATO-API.md` §4, Catálogos.

import {
  campaignCreateSchema,
  campaignUpdateSchema,
  type Campaign,
} from "../../types/campaign";
import { parseMockBody, route, type OpsMockRoute } from "../http";
import {
  assertUniqueName,
  auditOnCreate,
  auditOnUpdate,
  findOr404,
  nextId,
  replace,
  store,
} from "../store";

const DUPLICATE_NAME = "Ya existe una campaña con ese nombre";
const NOT_FOUND = "La campaña no existe";

function create(body: unknown): Campaign {
  const input = parseMockBody(campaignCreateSchema, body);
  const { campaigns } = store();
  assertUniqueName(campaigns, input.name, DUPLICATE_NAME);

  // El alta no recibe `is_enabled`: un catálogo nace habilitado (Anexo A §4).
  const created: Campaign = { id: nextId("c"), ...input, is_enabled: true, ...auditOnCreate() };
  campaigns.push(created);
  return created;
}

function update(campaignId: string, body: unknown): Campaign {
  const input = parseMockBody(campaignUpdateSchema, body);
  const { campaigns } = store();
  const current = findOr404(campaigns, campaignId, NOT_FOUND);

  // La unicidad se valida sobre el estado final y excluyendo a la propia entrada: guardar una
  // campaña sin cambiarle el nombre no puede chocar consigo misma.
  if (input.name !== undefined) assertUniqueName(campaigns, input.name, DUPLICATE_NAME, campaignId);

  return replace(campaigns, { ...current, ...input, ...auditOnUpdate() });
}

export const CAMPAIGN_ROUTES: OpsMockRoute[] = [
  route("GET", /^\/campanas$/, () => store().campaigns),
  route("POST", /^\/campanas$/, (request) => create(request.body)),
  route("PUT", /^\/campanas\/([^/]+)$/, (request) => update(request.params[0], request.body)),
];
