// Mock de `/campanas`. Contrato: `backlog/ANEXO-A-T005-CONTRATO-API.md` §4, Catálogos.

import {
  campaignCreateSchema,
  campaignUpdateSchema,
  type Campaign,
} from "../../types/campaign";
import { minutesOf } from "../../engine/time";
import {
  mockError,
  mockValidationError,
  parseMockBody,
  route,
  type OpsMockRoute,
} from "../http";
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
const INVALID_RANGE = "La hora de apertura debe ser anterior a la de cierre";

function create(body: unknown): Campaign {
  const input = parseMockBody(campaignCreateSchema, body);
  const { campaigns } = store();

  // El alta valida el rango en el **esquema**, no en el servicio: `CampaignCreate` lleva un
  // `@model_validator(mode="after")` (`ops_catalog.py:65`). Por eso el 422 sale con la forma de
  // Pydantic —`detail` como array de errores con `loc` y `msg`— y no como el string que devuelve la
  // edición, que lo lanza el servicio y la ruta envuelve con `str(exc)`. Las dos formas se replican
  // tal cual: es la única manera de comprobar que `detailMessage()` aplana las dos.
  if (minutesOf(input.operating_start) >= minutesOf(input.operating_end)) {
    throw mockValidationError([{ field: "", message: `Value error, ${INVALID_RANGE}` }]);
  }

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

  // El rango se valida sobre el resultado y no sobre lo que llegó, igual que el backend
  // (`ops_catalog_service.update_campaign`): una edición parcial puede traer solo una de las dos
  // horas, y comparar la que vino contra nada no diría si el rango quedó al revés. De ahí que la
  // validación esté en el servicio y no en el esquema, al revés que en el alta: `CampaignUpdate` no
  // conoce lo guardado.
  const operatingStart = input.operating_start ?? current.operating_start;
  const operatingEnd = input.operating_end ?? current.operating_end;
  if (minutesOf(operatingStart) >= minutesOf(operatingEnd)) {
    throw mockError(422, INVALID_RANGE);
  }

  return replace(campaigns, { ...current, ...input, ...auditOnUpdate() });
}

export const CAMPAIGN_ROUTES: OpsMockRoute[] = [
  route("GET", /^\/campanas$/, () => store().campaigns),
  route("POST", /^\/campanas$/, (request) => create(request.body)),
  route("PUT", /^\/campanas\/([^/]+)$/, (request) => update(request.params[0], request.body)),
];
