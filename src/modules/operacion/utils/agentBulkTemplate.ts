// La plantilla de cargue masivo de agentes (T-018): sus columnas, su nombre de archivo y las filas
// de ejemplo que se descargan.
//
// **Las columnas llevan nombres, no identificadores.** `agentBulkRowSchema` pide `campaign_id` y
// `allowed_activity_ids`, pero quien llena este archivo es una persona y nadie escribe `cmp_001` a
// mano. La traducción de nombre a id es de la lectura del archivo (T-019); acá se fija el formato
// que esa lectura va a encontrar, que es lo que C-12 dejaba abierto.
//
// Capa pura: recibe el catálogo ya resuelto y devuelve texto. No sabe de React, de la red ni de
// cómo se descarga el archivo.

import type { Activity } from "../types/activity";
import type { Campaign } from "../types/campaign";

/**
 * Separador de la columna `actividades`, que lleva varias en una sola celda.
 *
 * Punto y coma y no coma: la coma es el separador del propio CSV, y aunque `downloadCsv` entrecomilla
 * la celda, una persona que abra el archivo en Excel y lo vuelva a guardar puede perder ese
 * entrecomillado. El punto y coma sobrevive al viaje de ida y vuelta.
 */
export const ACTIVITY_SEPARATOR = ";";

/**
 * Las columnas, en orden. Son los campos de alta (`agentCreateSchema`) nombrados en español, porque
 * el archivo es copy visible: lo lee y lo llena Planeación, no el código.
 *
 * `row_number` de `agentBulkRowSchema` **no** es una columna: lo pone la lectura del archivo a
 * partir de la posición de la fila, que es para lo que existe (reportar el error en su fila).
 */
export const AGENT_TEMPLATE_HEADERS = [
  "nombre_completo",
  "campana",
  "actividades",
  "horas_semanales",
  "usuario",
] as const;

/** Cuántas actividades de la campaña entran en la fila de ejemplo que muestra varias. */
const EXAMPLE_ACTIVITY_COUNT = 2;

/**
 * El nombre de las filas de ejemplo.
 *
 * Es un relleno evidente y no una persona inventada: la plantilla se descarga para reemplazarlo, y
 * un nombre verosímil ahí terminaría cargado como agente por alguien que no borró la fila. Aun así
 * no alcanza con que se note: el panel pide borrarlas, porque el backend no tiene forma de
 * distinguir una fila de ejemplo de un agente de verdad.
 */
const EXAMPLE_NAMES = ["Nombre Apellido", "Otro Nombre Apellido"] as const;

/**
 * Las filas de ejemplo para una campaña, con sus actividades reales.
 *
 * Dos filas, porque las dos cosas que el formato no se explica solo son cómo va más de una actividad
 * y que las horas admiten media jornada.
 *
 * **La columna `usuario` va vacía en las dos.** El backend resuelve `user_id` contra la colección de
 * usuarios (`_validate_user` en `ops_agent_service.py`), así que ahí va un identificador interno que
 * nadie tiene a mano al llenar una planilla: cualquier valor de ejemplo haría que justo la fila que
 * enseña el formato se saltara con "el usuario no existe". Vacío es un alta válida —el agente queda
 * sin acceso al portal— y es el único valor que se puede poner sin consultar nada.
 *
 * Las actividades salen del catálogo que llega del backend. Si la campaña no tiene ninguna
 * habilitada, la celda va vacía: un agente sin actividades es un alta válida, y poner una actividad
 * que no existe haría fallar justo la fila que enseña el formato.
 */
export function agentTemplateRows(
  campaign: Campaign,
  activities: readonly Activity[],
): string[][] {
  const usable = activities.filter((activity) => activity.is_enabled).map((it) => it.name);

  return [
    [
      EXAMPLE_NAMES[0],
      campaign.name,
      usable.slice(0, EXAMPLE_ACTIVITY_COUNT).join(ACTIVITY_SEPARATOR),
      "40",
      "",
    ],
    // Horas con fracción: la media jornada existe y, sin un ejemplo, alguien la daría por imposible.
    [EXAMPLE_NAMES[1], campaign.name, usable.slice(0, 1).join(ACTIVITY_SEPARATOR), "37.5", ""],
  ];
}

/** `Plantilla agentes · Ventas` → `plantilla-agentes-ventas.csv`. */
export function agentTemplateFilename(campaign: Campaign): string {
  const slug = campaign.name
    .normalize("NFD")
    // Las tildes que `NFD` dejó sueltas: así "Atención" queda "atencion" y no "atenci-n".
    .replace(/[̀-ͯ]/g, "")
    .toLocaleLowerCase("es")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

  return slug === "" ? "plantilla-agentes.csv" : `plantilla-agentes-${slug}.csv`;
}

/**
 * Las actividades cuyo nombre lleva el separador adentro.
 *
 * Una sola de estas rompe la columna: "Llamadas; salientes" se leería como dos actividades y T-019
 * reportaría una fila inválida sin que el archivo se vea mal. Se avisa antes de descargar, que es el
 * único momento en que alguien puede corregir el catálogo.
 */
export function activitiesBreakingSeparator(activities: readonly Activity[]): string[] {
  return activities
    .filter((activity) => activity.is_enabled && activity.name.includes(ACTIVITY_SEPARATOR))
    .map((activity) => activity.name);
}
