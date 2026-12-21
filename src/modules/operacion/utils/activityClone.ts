// Qué se copia al arrancar el catálogo de una campaña desde la plantilla inicial o desde otra
// campaña, y qué se omite (T-030).
//
// Lógica pura: recibe lo que se quiere copiar y el catálogo que la campaña destino ya tiene, y
// devuelve las filas exactas que va a mandar el lote más las que no se mandan, con el motivo. Quién
// lee la plantilla, quién lee el catálogo origen y quién escribe es del hook
// (`hooks/useActivityClone.ts`); esta capa no toca React ni la red.

import type { Activity, ActivityBulkRow, ActivityTemplateRow } from "../types/activity";
import { sameActivityName } from "./activityForm";

/**
 * Una actividad candidata a copiarse, con lo único que el lote necesita.
 *
 * Es el denominador común de los dos orígenes: la plantilla trae `sort_order` pero no `id`, y el
 * catálogo de otra campaña trae las dos cosas. El lote no recibe ninguna de las dos —el orden lo da
 * la posición de la fila— así que acá se reducen las dos formas a la misma.
 */
export interface CloneCandidate {
  name: string;
  color: string;
  counts_for_coverage: boolean;
}

/** Por qué una candidata no se va a copiar. */
export type CloneOmissionReason = "existing" | "repeated";

export interface CloneOmission {
  name: string;
  reason: CloneOmissionReason;
}

/** Lo que se va a mandar y lo que no, listo para mostrarlo antes de escribir nada. */
export interface ClonePlan {
  /** Las filas del lote, numeradas desde 1 y en el orden en que se van a crear. */
  rows: ActivityBulkRow[];
  /** Las candidatas que no viajan, con su motivo. */
  omissions: CloneOmission[];
}

/** La plantilla inicial como candidatas, en el orden en que el backend la numeró. */
export function candidatesFromTemplate(
  template: readonly ActivityTemplateRow[],
): CloneCandidate[] {
  return [...template]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map(({ name, color, counts_for_coverage }) => ({ name, color, counts_for_coverage }));
}

/**
 * El catálogo de otra campaña como candidatas, en su orden configurado.
 *
 * **Solo las activas.** Una actividad retirada del catálogo origen es parte de su historia —se
 * conserva porque hay celdas programadas con ella (T-029)— y arrastrarla a una campaña nueva
 * crearía algo que nace sin ofrecerse, que no es lo que nadie pidió al copiar un catálogo.
 */
export function candidatesFromCampaign(activities: readonly Activity[]): CloneCandidate[] {
  return activities
    .filter((activity) => activity.is_enabled)
    .sort((a, b) => a.sort_order - b.sort_order)
    .map(({ name, color, counts_for_coverage }) => ({ name, color, counts_for_coverage }));
}

/**
 * Qué se va a crear en la campaña destino y qué se omite.
 *
 * Omite dos cosas, y las distingue porque no se leen igual:
 *
 * - `existing`: ese nombre ya está en el catálogo destino. Se compara con `sameActivityName`, que es
 *   la misma regla del índice único del backend (collation `es` con `strength: 2`: "Ventas" y
 *   "ventas" son el mismo nombre, "Ventás" es otro). Se mira el catálogo **completo** del destino,
 *   deshabilitadas incluidas, porque el índice no distingue por estado.
 * - `repeated`: la candidata se repite dentro del propio origen. No debería pasar —los dos orígenes
 *   salen de catálogos con nombre único— pero si pasa, el backend saltaría la segunda igual y es
 *   mejor decirlo antes que mostrarlo como un rechazo del servidor.
 *
 * El backend vuelve a validar las dos cosas y manda su `skipped`: esto es un adelanto para la vista
 * previa, no un reemplazo. Entre dos pestañas abiertas el catálogo cargado puede estar viejo, y ahí
 * la última palabra la tiene el servidor.
 */
export function buildClonePlan(
  candidates: readonly CloneCandidate[],
  destination: readonly Activity[],
): ClonePlan {
  const rows: ActivityBulkRow[] = [];
  const omissions: CloneOmission[] = [];
  const taken: string[] = destination.map((activity) => activity.name);

  for (const candidate of candidates) {
    const name = candidate.name.trim();

    if (taken.some((it) => sameActivityName(it, name))) {
      // Ya estaba en el destino, o la dejó una candidata anterior de este mismo lote.
      const isRepeat = rows.some((row) => sameActivityName(row.name, name));
      omissions.push({ name, reason: isRepeat ? "repeated" : "existing" });
      continue;
    }

    taken.push(name);
    // `row_number` arranca en 1 y numera **lo que viaja**, no la posición en el origen: es con lo
    // que el backend señala la fila en `skipped`, así que tiene que coincidir con el índice del
    // arreglo que se manda.
    rows.push({
      name,
      color: candidate.color,
      counts_for_coverage: candidate.counts_for_coverage,
      row_number: rows.length + 1,
    });
  }

  return { rows, omissions };
}
