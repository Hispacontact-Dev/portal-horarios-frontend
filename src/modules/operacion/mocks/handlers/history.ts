// Mock de `/historial`. Contrato: `backlog/ANEXO-A-T005-CONTRATO-API.md` §4.
//
// Sin paginación: el backend no pagina ninguna lista y dimensionar la página depende de C-04. El
// hueco está anotado en el Anexo A §8.

import type { OpsChangeRecord } from "../../types/history";
import { route, type OpsMockRequest, type OpsMockRoute } from "../http";
import { store } from "../store";

/**
 * La línea de tiempo, de lo más reciente a lo más viejo.
 *
 * Los filtros del historial son opcionales: una clave ausente no filtra. `date_from` y `date_to` se
 * comparan como texto porque un ISO ordena igual como texto que como fecha, y `date_to` se mide
 * contra el día (no contra el instante) para que incluya el día entero.
 */
function listHistory(request: OpsMockRequest): OpsChangeRecord[] {
  const entityType = request.query.get("entity_type");
  const entityId = request.query.get("entity_id");
  const actorId = request.query.get("actor_id");
  const dateFrom = request.query.get("date_from");
  const dateTo = request.query.get("date_to");

  return store()
    .history.filter((record) => {
      const day = record.occurred_at.slice(0, 10);
      return (
        (entityType === null || record.entity_type === entityType) &&
        (entityId === null || record.entity_id === entityId) &&
        (actorId === null || record.actor_id === actorId) &&
        (dateFrom === null || day >= dateFrom.slice(0, 10)) &&
        (dateTo === null || day <= dateTo.slice(0, 10))
      );
    })
    .sort((left, right) => right.occurred_at.localeCompare(left.occurred_at));
}

export const HISTORY_ROUTES: OpsMockRoute[] = [
  route("GET", /^\/historial$/, (request) => listHistory(request)),
];
