// Mock de `/semanas`. Contrato: `backlog/ANEXO-A-T005-CONTRATO-API.md` §4.
//
// El backend todavía no expone estas rutas (es su etapa 5, bloqueada por C-07 para despublicar),
// así que acá son la única forma de construir la pantalla de Publicación.
//
// No hay despublicar: C-07 no definió si la operación es reversible y T-004 decidió no modelarla.

import { parseISODate } from "@/lib/utils/week";

import { publishInputSchema, type WeekPublication } from "../../types/publication";
import { mockError, parseMockBody, route, type OpsMockRequest, type OpsMockRoute } from "../http";
import { findOr404, recordHistory, store } from "../store";

const ALREADY_PUBLISHED = "Esta semana ya está publicada";

function requireQuery(request: OpsMockRequest, key: string): string {
  const value = request.query.get(key);
  if (value === null) throw mockError(422, `Falta el parámetro obligatorio "${key}"`);
  return value;
}

function requireMonday(weekStart: string): void {
  if (parseISODate(weekStart).getDay() !== 1) {
    throw mockError(422, `La semana tiene que empezar en lunes y "${weekStart}" no lo es`);
  }
}

/**
 * El estado de publicación de una campaña-semana.
 *
 * Una semana sin registro **no es un 404**: es una semana en construcción que nadie tocó todavía.
 * La semana no es una entidad que se cree, es una coordenada.
 */
export function publicationOf(campaignId: string, weekStart: string): WeekPublication {
  const found = store().publications.find(
    (it) => it.campaign_id === campaignId && it.week_start === weekStart,
  );
  return (
    found ?? {
      campaign_id: campaignId,
      week_start: weekStart,
      state: "draft",
      published_at: null,
      published_by: null,
    }
  );
}

function read(request: OpsMockRequest): WeekPublication {
  const campaignId = requireQuery(request, "campaign_id");
  const weekStart = requireQuery(request, "week_start");
  requireMonday(weekStart);
  findOr404(store().campaigns, campaignId, "La campaña no existe");

  return publicationOf(campaignId, weekStart);
}

function publish(body: unknown): WeekPublication {
  const input = parseMockBody(publishInputSchema, body);
  requireMonday(input.week_start);
  const { campaigns, publications } = store();
  findOr404(campaigns, input.campaign_id, "La campaña no existe");

  const current = publicationOf(input.campaign_id, input.week_start);
  // Publicar dos veces no es idempotente acá: el backend responde 409 para que la pantalla avise
  // que alguien más publicó en el medio, en vez de hacer de cuenta que fue esta persona.
  if (current.state === "published") throw mockError(409, ALREADY_PUBLISHED);

  const published: WeekPublication = {
    ...current,
    state: "published",
    published_at: new Date().toISOString().slice(0, 19),
    published_by: "u_planeacion",
  };

  const index = publications.findIndex(
    (it) => it.campaign_id === input.campaign_id && it.week_start === input.week_start,
  );
  if (index === -1) publications.push(published);
  else publications[index] = published;

  recordHistory("week_publication", `${input.campaign_id}:${input.week_start}`, "publish", [
    { field: "state", old_value: "draft", new_value: "published" },
  ]);

  return published;
}

export const PUBLICATION_ROUTES: OpsMockRoute[] = [
  route("GET", /^\/semanas$/, (request) => read(request)),
  // Antes de nada con parámetro: `/semanas/publicar` es una ruta literal.
  route("POST", /^\/semanas\/publicar$/, (request) => publish(request.body)),
];
