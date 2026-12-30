// La única puerta del mock: recibe lo mismo que `opsFetch` le iba a pasar a `apiFetch` y devuelve
// el payload crudo que habría devuelto el backend.
//
// Se carga en diferido desde `api/client.ts`, así que con el flag apagado este módulo —y las
// fixtures que arrastra— no se pide nunca.

import { mockDelay, mockError, type OpsMockMethod, type OpsMockRequest } from "./http";
import { ABSENCE_STATUS_ROUTES } from "./handlers/absenceStatuses";
import { ACTIVITY_ROUTES } from "./handlers/activities";
import { AGENT_ROUTES } from "./handlers/agents";
import { CAMPAIGN_ROUTES } from "./handlers/campaigns";
import { COVERAGE_ROUTES } from "./handlers/coverage";
import { HISTORY_ROUTES } from "./handlers/history";
import { NOTIFICATION_ROUTES } from "./handlers/notifications";
import { PROGRAM_ROUTES } from "./handlers/program";
import { PUBLICATION_ROUTES } from "./handlers/publications";
import { REST_ROUTES } from "./handlers/rests";
import { SHIFT_ROUTES } from "./handlers/shifts";
import { WEEK_COPY_ROUTES } from "./handlers/weekCopy";

// El orden importa: gana la primera que coincide, así que una ruta con parámetro nunca puede ir
// antes de una literal que empiece igual.
const ROUTES = [
  ...CAMPAIGN_ROUTES,
  ...ACTIVITY_ROUTES,
  ...ABSENCE_STATUS_ROUTES,
  ...AGENT_ROUTES,
  ...REST_ROUTES,
  ...SHIFT_ROUTES,
  ...PROGRAM_ROUTES,
  ...PUBLICATION_ROUTES,
  ...WEEK_COPY_ROUTES,
  ...COVERAGE_ROUTES,
  ...HISTORY_ROUTES,
  ...NOTIFICATION_ROUTES,
];

export async function resolveOpsMock(
  path: string,
  method: OpsMockMethod,
  body: unknown,
  signal?: AbortSignal,
): Promise<unknown> {
  const [pathname, rawQuery = ""] = path.split("?");

  const found = ROUTES.map((candidate) => ({
    candidate,
    match: candidate.method === method ? candidate.pattern.exec(pathname) : null,
  })).find((it): it is { candidate: (typeof ROUTES)[number]; match: RegExpExecArray } => it.match !== null);

  // El retardo se paga exista o no la ruta: si el 404 fuera instantáneo, el tiempo de respuesta
  // delataría qué está mockeado y qué no, y el mock dejaría de parecerse a una red.
  await mockDelay(signal);

  if (found === undefined) {
    throw mockError(404, `No hay mock para ${method} ${pathname} (T-006)`);
  }

  const request: OpsMockRequest = {
    method,
    params: found.match.slice(1),
    query: new URLSearchParams(rawQuery),
    body,
  };

  return found.candidate.handler(request);
}
