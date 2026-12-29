// Filtros, búsqueda y orden del catálogo de actividades (T-023 y T-026).
//
// Los tres se resuelven **en cliente**: `GET /campanas/{campaign_id}/actividades` no acepta ningún
// parámetro —devuelve el catálogo entero de la campaña, deshabilitadas incluidas— así que el estado
// y el texto se aplican sobre la respuesta que el store ya tiene cacheada por campaña. Mismo
// reparto que el maestro de agentes, y por el mismo motivo: lo que el endpoint no filtra, lo filtra
// quien pinta la lista.

import type { Activity } from "../types/activity";
import { normalizeSearchText } from "./agentsFilters";

/**
 * El estado por el que se filtra el catálogo.
 *
 * `"all"` no es un valor de `is_enabled`: significa "sin filtro". Son los tres del maestro de
 * agentes con el vocabulario de un catálogo —una actividad se habilita, no se contrata—, así que la
 * pantalla se lee igual sin que los dos dominios compartan tipo.
 */
export type ActivityStatusFilter = "enabled" | "disabled" | "all";

/** Activas: es el catálogo con el que se programa. La inactiva se conserva por los históricos. */
export const DEFAULT_ACTIVITY_STATUS_FILTER: ActivityStatusFilter = "enabled";

// En el orden en que se ofrecen: el por omisión primero y "todas" al final, que es el que amplía.
export const ACTIVITY_STATUS_FILTERS: readonly ActivityStatusFilter[] = [
  "enabled",
  "disabled",
  "all",
];

export const ACTIVITY_STATUS_FILTER_LABELS: Record<ActivityStatusFilter, string> = {
  enabled: "Activas",
  disabled: "Inactivas",
  all: "Todas",
};

export function isActivityStatusFilter(value: string | null): value is ActivityStatusFilter {
  return value !== null && (ACTIVITY_STATUS_FILTERS as readonly string[]).includes(value);
}

export interface ActivityClientFilters {
  /** Texto libre, ya recortado. Vacío es "sin búsqueda". */
  query: string;
  status: ActivityStatusFilter;
}

/**
 * Si la actividad responde a la búsqueda.
 *
 * Solo por nombre: es lo único que Planeación conoce de una actividad. El `id` lo genera el backend
 * y nadie lo tipea, y el color no se busca escribiendo un hex.
 *
 * `needle` llega ya normalizado para no repetir la normalización en cada fila.
 */
export function matchesActivitySearch(activity: Activity, needle: string): boolean {
  return normalizeSearchText(activity.name).includes(needle);
}

/**
 * El catálogo filtrado por los dos criterios, que se combinan: una actividad tiene que cumplir con
 * los dos.
 *
 * Sin filtros devuelve la misma referencia que recibió, no una copia: así el `useMemo` de la vista
 * no invalida el orden cuando no hay nada que filtrar.
 */
export function filterActivities(
  activities: readonly Activity[],
  { query, status }: ActivityClientFilters,
): readonly Activity[] {
  const needle = normalizeSearchText(query.trim());
  if (needle === "" && status === "all") return activities;

  return activities.filter((activity) => {
    if (status !== "all" && activity.is_enabled !== (status === "enabled")) return false;
    return needle === "" || matchesActivitySearch(activity, needle);
  });
}

// El mismo comparador que el maestro: iguala acentos y mayúsculas, y ordena "Tramo 2" antes que
// "Tramo 10". Se declara acá y no se importa porque el de `agentsTable.ts` es privado de ese
// módulo, y exportarlo acoplaría el orden de dos tablas que no tienen por qué cambiar juntas.
const collator = new Intl.Collator("es", { sensitivity: "base", numeric: true });

/**
 * El catálogo en el orden que configuró Planeación (T-026), desempatando por nombre.
 *
 * El desempate importa mientras el backfill del backend
 * (`python -m src.cli backfill-ops-activity-order`) no haya corrido: ahí los documentos viejos se
 * leen todos con `sort_order: 0` y, sin segundo criterio, las filas saldrían en el orden en que vino
 * la respuesta, que cambia entre pedidos y las haría saltar sin que nadie tocara nada.
 *
 * Se ordena acá aunque el `GET` ya venga ordenado, y no es trabajo repetido: el reordenamiento
 * actualiza la caché de forma optimista antes de que conteste el backend, y así lo que se pinta sale
 * del `sort_order` de cada fila y no del orden del arreglo que quedó en el store.
 */
export function sortActivitiesByOrder(activities: readonly Activity[]): Activity[] {
  return [...activities].sort(
    (a, b) => a.sort_order - b.sort_order || collator.compare(a.name, b.name),
  );
}

/**
 * Los ids del catálogo en el orden en que quedarían si se mueve una actividad `offset` lugares.
 *
 * Es lo que viaja en `PATCH …/actividades/orden`, así que sale del catálogo **completo** de la
 * campaña y no de la vista filtrada: una lista que no cubre todas las actividades es un 422.
 * Devuelve `null` cuando el movimiento no tiene a dónde ir —la primera hacia arriba, la última hacia
 * abajo—, que es la señal para no mandar nada.
 */
export function moveActivityInOrder(
  activities: readonly Activity[],
  activityId: string,
  offset: number,
): string[] | null {
  const ordered = sortActivitiesByOrder(activities);
  const from = ordered.findIndex((activity) => activity.id === activityId);
  if (from === -1) return null;

  const to = from + offset;
  if (to < 0 || to >= ordered.length) return null;

  const ids = ordered.map((activity) => activity.id);
  const [moved] = ids.splice(from, 1);
  ids.splice(to, 0, moved!);
  return ids;
}

/**
 * Cuántos agentes activos tienen habilitada cada actividad, indexado por id de actividad.
 *
 * Se deriva en cliente porque el contrato no trae el conteo: sale de cruzar el maestro de la misma
 * campaña (`GET /agentes?campaign_id=&status=active`) con `allowed_activity_ids`. Cuenta **activos**
 * y no el total histórico: es la lista con la que se programa, y es el mismo número que el maestro
 * muestra con su filtro por omisión.
 *
 * Una actividad sin agentes no aparece en el mapa; quien lo lee resuelve el ausente como cero.
 */
export function countAgentsByActivity(
  agents: readonly { allowed_activity_ids: readonly string[] }[],
): Record<string, number> {
  const counts: Record<string, number> = {};

  for (const agent of agents) {
    for (const activityId of agent.allowed_activity_ids) {
      counts[activityId] = (counts[activityId] ?? 0) + 1;
    }
  }

  return counts;
}
