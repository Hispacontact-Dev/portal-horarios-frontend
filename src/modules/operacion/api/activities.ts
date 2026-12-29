// Actividades por campaña (brief §5). El concepto único del producto: lo que el agente está
// haciendo en cada franja.
//
// Contrato: `backlog/ANEXO-A-T005-CONTRATO-API.md` §4. Las actividades cuelgan de la campaña en la
// ruta porque es su dueña: no hay actividad sin campaña.

import { z } from "zod";

import {
  activityBulkResultSchema,
  activityBulkRowSchema,
  activityOrderSchema,
  activitySchema,
  activityTemplateRowSchema,
  type Activity,
  type ActivityBulkResult,
  type ActivityBulkRow,
  type ActivityCreate,
  type ActivityTemplateRow,
  type ActivityUpdate,
} from "../types/activity";
import { opsFetch, parseOpsPayload } from "./client";

const DUPLICATE_NAME_MESSAGE = "Ya existe una actividad con ese nombre en la campaña";
const ORDER_PATH = "/campanas/{campaign_id}/actividades/orden";
const BULK_PATH = "/campanas/{campaign_id}/actividades/carga-masiva";
// El 422 del reorden no es un campo mal escrito: es una lista que no describe el catálogo completo
// (falta alguna, sobra alguna o hay una repetida). El backend detalla cuál en `detail`, que
// `detailMessage()` aplana; este copy es el respaldo cuando no viene nada legible.
const ORDER_MISMATCH_MESSAGE =
  "El orden que se intentó guardar no coincide con las actividades de la campaña";

export async function listActivities(campaignId: string, signal?: AbortSignal): Promise<Activity[]> {
  return opsFetch(`/campanas/${campaignId}/actividades`, z.array(activitySchema), { signal });
}

// La campaña sale del propio input en vez de viajar como parámetro aparte: `ActivityCreate` ya la
// trae, y dos fuentes del mismo id se contradicen tarde o temprano.
export async function createActivity(input: ActivityCreate): Promise<Activity> {
  return opsFetch(`/campanas/${input.campaign_id}/actividades`, activitySchema, {
    method: "POST",
    body: input,
    errorCopy: { 409: DUPLICATE_NAME_MESSAGE },
  });
}

// `ActivityUpdate` no admite `campaign_id` (ver `types/activity.ts`): mover una actividad de
// campaña dejaría huérfanas las celdas ya programadas con ella.
export async function updateActivity(
  campaignId: string,
  activityId: string,
  input: ActivityUpdate,
): Promise<Activity> {
  return opsFetch(`/campanas/${campaignId}/actividades/${activityId}`, activitySchema, {
    method: "PUT",
    body: input,
    errorCopy: { 409: DUPLICATE_NAME_MESSAGE },
  });
}

/**
 * Saca una actividad del catálogo, o la vuelve a poner. Sin cuerpo —la operación la dice la ruta— y
 * devuelve la actividad con su `is_enabled` nuevo. Mismo par que `disableShiftTemplate`.
 *
 * Va por `PATCH` y no por el `PUT`: `ActivityUpdate` no admite `is_enabled` a propósito, porque
 * retirar una actividad no es editar su configuración.
 *
 * **Deshabilitar no limpia nada.** Las celdas ya programadas con esta actividad siguen en pie y los
 * agentes la conservan en `allowed_activity_ids`: el backend solo da vuelta la bandera
 * (`ops_catalog_service._set_enabled`). Lo que cambia es que deja de ofrecerse de acá en adelante.
 */
export async function setActivityEnabled(
  campaignId: string,
  activityId: string,
  isEnabled: boolean,
): Promise<Activity> {
  const operation = isEnabled ? "enable" : "disable";
  return opsFetch(
    `/campanas/${campaignId}/actividades/${activityId}/${operation}`,
    activitySchema,
    { method: "PATCH" },
  );
}

/**
 * Guarda el orden del catálogo de una campaña (T-026). La posición de cada id **es** su
 * `sort_order`: el backend numera 0, 1, 2… y devuelve el catálogo entero ya reordenado.
 *
 * **La lista tiene que traer todas las actividades de la campaña**, deshabilitadas incluidas, o el
 * backend contesta 422 diciendo cuáles faltan, sobran o se repiten. Por eso quien llama ordena
 * sobre el catálogo completo y no sobre una vista filtrada: un subconjunto no describe un orden.
 *
 * Es una operación propia y no `sort_order` dentro del `PUT` porque reordenar toca varias
 * actividades a la vez: un `PUT` por fila dejaría el catálogo a medio ordenar si una falla. Acá el
 * backend lo aplica en una sola transacción, todo o nada.
 *
 * Devuelve el catálogo completo —y no `204`— para poder confirmar el resultado sin una lectura
 * extra, y para tener contra qué volver si el optimismo de la pantalla no coincide.
 */
export async function reorderActivities(
  campaignId: string,
  activityIds: readonly string[],
): Promise<Activity[]> {
  // Se valida antes de salir a la red: una lista vacía es un error de quien llama, no del backend,
  // y conviene que se vea con el campo señalado en vez de volver como un 422 genérico.
  const payload = parseOpsPayload(activityOrderSchema, { activity_ids: activityIds }, ORDER_PATH);

  return opsFetch(`/campanas/${campaignId}/actividades/orden`, z.array(activitySchema), {
    method: "PATCH",
    body: payload,
    errorCopy: { 422: ORDER_MISMATCH_MESSAGE },
  });
}

/**
 * La plantilla inicial de actividades del producto (T-030).
 *
 * **No cuelga de la campaña**: la plantilla todavía no pertenece a ninguna, y por eso sus filas
 * vienen sin `id` y sin `campaign_id`. Es una lectura y no una operación que cree —no existe un
 * `aplicar-plantilla`—, porque la tarea exige vista previa y confirmación antes de escribir;
 * aplicarla es `bulkCreateActivities` con estas mismas filas.
 */
export async function getActivityTemplate(signal?: AbortSignal): Promise<ActivityTemplateRow[]> {
  return opsFetch("/plantilla-actividades", z.array(activityTemplateRowSchema), { signal });
}

/**
 * Alta en lote del catálogo de una campaña: es lo que aplica la plantilla inicial y lo que clona el
 * catálogo de otra campaña (T-030).
 *
 * **No es todo o nada**: devuelve `created` y `skipped` con el número de fila y el motivo, igual que
 * `bulkCreateAgents`. Un nombre repetido —contra lo guardado o contra otra fila del mismo lote— sale
 * en `skipped` con 200; lo que sí voltea el lote entero es una campaña inexistente, deshabilitada o
 * con el id mal formado, que vuelve como 422.
 *
 * Las actividades se crean **en el orden de `rows`**, a continuación de las que la campaña ya tenía:
 * el `sort_order` lo pone el servicio y por eso la fila no lo manda. Quien arma las filas decide el
 * orden poniéndolas en ese orden.
 */
export async function bulkCreateActivities(
  campaignId: string,
  rows: readonly ActivityBulkRow[],
): Promise<ActivityBulkResult> {
  // Se valida antes de salir: una fila sin nombre o con un color que no es hex volvería como un 422
  // genérico del lote y nadie sabría cuál fila mirar.
  const validRows = parseOpsPayload(z.array(activityBulkRowSchema), rows, BULK_PATH);

  // El cuerpo va envuelto en `rows`, como el lote de agentes: deja lugar a metadatos del origen sin
  // romper el contrato.
  return opsFetch(`/campanas/${campaignId}/actividades/carga-masiva`, activityBulkResultSchema, {
    method: "POST",
    body: { rows: validRows },
  });
}
