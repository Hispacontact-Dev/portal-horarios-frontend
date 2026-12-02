// Las claves con las que el módulo indexa lo que carga.
//
// La semana se identifica por campaña + lunes + los filtros de la vista, nunca por un offset: así
// la identifica el backend (`GET /programacion` responde 422 si `week_start` no cae lunes) y así la
// clave queda estable entre montajes, que es lo que hace posible la caché.

import type { ProgramFilters } from "../types/program";

/**
 * La clave de una semana de programación: `"c1|2026-12-01|date=null|agent=null|act=null"`.
 *
 * Los cinco filtros entran, incluidos los que están en `null`, porque la respuesta del backend
 * cambia con cada uno (un `date` devuelve un solo día; un `agent_id` recorta las filas). Dos
 * consultas distintas no pueden compartir entrada: eso es lo que evita mezclar datos.
 */
export function weekKey(filters: ProgramFilters): string {
  return [
    `campaign=${filters.campaign_id ?? "null"}`,
    `week=${filters.week_start ?? "null"}`,
    `date=${filters.date ?? "null"}`,
    `agent=${filters.agent_id ?? "null"}`,
    `activity=${filters.activity_id ?? "null"}`,
  ].join("|");
}

/**
 * Si esa clave pertenece a la campaña: es lo que permite tirar sus semanas de una vez cuando algo
 * las deja viejas a todas (publicar, por ejemplo).
 *
 * Preguntarlo acá y no en el reducer es a propósito: el formato de la clave lo conoce este archivo y
 * nadie más, así que cambiarlo no obliga a buscar `split("|")` repartidos por el módulo.
 */
export function isWeekKeyOfCampaign(key: string, campaignId: string): boolean {
  return key.startsWith(`campaign=${campaignId}|`);
}
