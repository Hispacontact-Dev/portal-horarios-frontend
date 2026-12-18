// Mock de `/estados-programacion`. Contrato: `backlog/ANEXO-A-T005-CONTRATO-API.md` §4.
//
// Es un recurso propio del módulo y no `/statuses` del portal de Junta: mientras C-05 esté abierta,
// tocar uno no puede impactar al otro.

import {
  absenceStatusCreateSchema,
  absenceStatusUpdateSchema,
  type AbsenceStatus,
} from "../../types/absenceStatus";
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

const DUPLICATE_NAME = "Ya existe un estado con ese nombre";
const NOT_FOUND = "El estado no existe";

function create(body: unknown): AbsenceStatus {
  const input = parseMockBody(absenceStatusCreateSchema, body);
  const { absenceStatuses } = store();
  assertUniqueName(absenceStatuses, input.name, DUPLICATE_NAME);

  // `counts_for_coverage` no viaja en el alta y el backend tampoco lo almacena: es la constante
  // `false` del brief §9, y el esquema la declara como literal.
  const created: AbsenceStatus = {
    id: nextId("st"),
    ...input,
    is_enabled: true,
    counts_for_coverage: false,
    ...auditOnCreate(),
  };
  absenceStatuses.push(created);
  return created;
}

function update(statusId: string, body: unknown): AbsenceStatus {
  const input = parseMockBody(absenceStatusUpdateSchema, body);
  const { absenceStatuses } = store();
  const current = findOr404(absenceStatuses, statusId, NOT_FOUND);

  if (input.name !== undefined) {
    assertUniqueName(absenceStatuses, input.name, DUPLICATE_NAME, statusId);
  }

  return replace(absenceStatuses, { ...current, ...input, ...auditOnUpdate() });
}

// Retirar un estado del catálogo solo da vuelta la bandera: las franjas ya programadas con él no se
// tocan, igual que en el backend (`ops_catalog_service._set_enabled`). Lo que cambia es que deja de
// ofrecerse.
function setEnabled(statusId: string, isEnabled: boolean): AbsenceStatus {
  const { absenceStatuses } = store();
  const current = findOr404(absenceStatuses, statusId, NOT_FOUND);
  if (current.is_enabled === isEnabled) return current;

  return replace(absenceStatuses, { ...current, is_enabled: isEnabled, ...auditOnUpdate() });
}

export const ABSENCE_STATUS_ROUTES: OpsMockRoute[] = [
  route("GET", /^\/estados-programacion$/, () => store().absenceStatuses),
  route("POST", /^\/estados-programacion$/, (request) => create(request.body)),
  route("PUT", /^\/estados-programacion\/([^/]+)$/, (request) =>
    update(request.params[0], request.body),
  ),
  route("PATCH", /^\/estados-programacion\/([^/]+)\/disable$/, (request) =>
    setEnabled(request.params[0], false),
  ),
  route("PATCH", /^\/estados-programacion\/([^/]+)\/enable$/, (request) =>
    setEnabled(request.params[0], true),
  ),
];
