// La semana del módulo: su lunes, sus siete fechas y su número (T-010).
//
// La semana va de **lunes a domingo** porque la operación cubre el fin de semana: no hay días que
// queden fuera de la programación (`weekdaySchema` en `types/primitives`). Es también la forma en
// que el backend indexa la semana: `GET /programacion?semana=<lunes>` y `GET /mi-horario?semana=`
// esperan el lunes como clave.
//
// Las fechas son `IsoDate` ("YYYY-MM-DD"), no `Date`, por la misma razón que el contrato las manda
// así: una fecha suelta no tiene hora ni zona, y en cuanto se vuelve `Date` empieza a tenerlas. La
// conversión a `Date` queda encerrada acá adentro y nunca cruza la frontera de la función.
//
// Zona horaria: acá no hace falta ninguna, y ése es el punto. `mondayOf`, `addDays` y `toISODate`
// del chasis (`@/lib/utils/week`) hacen aritmética de **calendario local** sobre fechas sin hora, y
// sumar un día a un `YYYY-MM-DD` da el mismo resultado en cualquier offset. Por eso esto los
// envuelve en vez de reimplementarlos, y por eso no se mete `PORTAL_TIME_ZONE`: la zona recién
// importa al convertir un instante del backend o al escribir la fecha en pantalla, y eso es de
// `utils/format.ts`. (Que Colombia no tenga horario de verano es cierto, pero no es lo que sostiene
// esta cuenta.)

import { addDays, mondayOf, parseISODate, toISODate } from "@/lib/utils/week";

import type { IsoDate } from "../types/primitives";

/** Cuántos días tiene la semana de programación. Lunes a domingo, sin excepciones. */
export const DAYS_PER_WEEK = 7;

const MS_PER_DAY = 86_400_000;

/** El lunes de la semana que contiene esa fecha. La clave con la que se le pide la semana al backend. */
export function weekStartOf(date: IsoDate): IsoDate {
  return toISODate(mondayOf(parseISODate(date)));
}

/** Las siete fechas de la semana, de lunes a domingo. Las filas de día de la grilla. */
export function weekDatesOf(weekStart: IsoDate): IsoDate[] {
  const monday = parseISODate(weekStart);
  return Array.from({ length: DAYS_PER_WEEK }, (_, day) => toISODate(addDays(monday, day)));
}

/**
 * El número de semana ISO 8601 de esa fecha.
 *
 * ISO y no "la semana número N del año calendario" porque es la numeración que acompaña a la semana
 * lunes-domingo: la semana 1 es la que contiene el primer jueves del año, así que una semana nunca
 * queda partida entre dos números. El costo es que los últimos días de diciembre pueden caer en la
 * semana 1 del año siguiente, y los primeros de enero en la 52 o 53 del anterior — que es
 * exactamente lo correcto: son la misma semana de operación.
 *
 * Se cuenta desde el **jueves** de la semana porque es el día que, por definición de ISO, siempre
 * cae en el año al que la semana pertenece.
 *
 * Es una etiqueta para mostrar, no un dato del contrato: el backend no expone número de semana —
 * identifica la semana por campaña más lunes—, así que no hay con qué discrepar.
 */
export function weekNumberOf(date: IsoDate): number {
  const thursday = addDays(mondayOf(parseISODate(date)), 3);
  const firstOfWeekYear = new Date(thursday.getFullYear(), 0, 1);
  const elapsedDays = Math.round((thursday.getTime() - firstOfWeekYear.getTime()) / MS_PER_DAY);

  return Math.floor(elapsedDays / DAYS_PER_WEEK) + 1;
}
