// Las filas que no quedaron cargadas después de un envío, y el archivo con el que se corrigen
// (T-021).
//
// Contrato: `backlog/ANEXO-A-T005-CONTRATO-API.md` §4. El endpoint da de alta y nada más —devuelve
// `created` y `skipped`—, así que acá no hay "actualizados": lo que se reporta son las tres clases
// que el flujo sí sabe distinguir, y cada una se corrige distinto.

import type { AgentBulkSkipped } from "../types/agent";
import type { AgentBulkCells, AgentBulkRowReport } from "./agentBulkRead";
import { AGENT_TEMPLATE_HEADERS } from "./agentBulkTemplate";

/**
 * De dónde salió el rechazo.
 *
 * No es una etiqueta decorativa: cada clase se arregla en otro lado. `file` se corrige en el archivo
 * —o en la vista previa, que es lo mismo—; `backend` casi siempre es un choque con el maestro que
 * pasó mientras se llenaba el CSV; y `unsent` no es un rechazo, es una fila de la que no sabemos
 * nada porque la carga se cortó antes de llegar.
 */
export type AgentBulkFailureOrigin = "file" | "backend" | "unsent";

export interface AgentBulkFailure {
  /** La línea del archivo, con el encabezado como 1: la que la persona ve en Excel. */
  lineNumber: number;
  origin: AgentBulkFailureOrigin;
  /** Qué hay que arreglar, en una frase: va tal cual a la columna `motivo` del archivo. */
  reason: string;
  /** La fila como quedó —con las correcciones de la vista previa—, para reescribirla en el archivo. */
  cells: AgentBulkCells;
}

export interface AgentBulkFailuresInput {
  /** El informe de lectura, que es de dónde salen las celdas y los errores del archivo. */
  rows: readonly AgentBulkRowReport[];
  /** Las filas que el backend contestó que no cargó. */
  skipped: readonly AgentBulkSkipped[];
  /** Dónde se cortó el envío, o `null` si llegó hasta el final. */
  stoppedAtLine: number | null;
}

/**
 * Lo que se escribe en la columna `motivo` de una fila que nunca se intentó.
 *
 * Dice "no se intentó" y no "falló" porque son cosas distintas, y porque de la tanda que se cortó no
 * volvió respuesta: el backend crea fila por fila, así que esta fila pudo haber quedado creada o
 * pudo haber sido rechazada, y de ninguna de las dos cosas quedó constancia. Mandarla de nuevo a
 * ciegas es exactamente cómo se duplican los agentes, y por eso el texto manda a mirar el maestro
 * antes que nada.
 */
const UNSENT_REASON =
  "No se intentó: la carga se cortó antes de llegar a esta fila. De esa tanda no volvió respuesta, así que la fila pudo quedar creada o pudo ser rechazada, sin constancia de cuál de las dos. Buscala en el maestro antes de volver a cargarla, para no darla de alta dos veces.";

/** Celdas vacías para una línea que el informe ya no tiene: el archivo igual lleva su motivo. */
const EMPTY_CELLS: AgentBulkCells = {
  nombre_completo: "",
  campana: "",
  actividades: "",
  horas_semanales: "",
  usuario: "",
};

/**
 * Los errores de una fila, en una sola frase.
 *
 * Se juntan con " · " y cada uno nombra su columna, porque en el archivo hay una sola celda de
 * motivo y una fila puede tener tres cosas mal a la vez: perder dos de las tres obligaría a bajar el
 * archivo, corregir, subirlo y descubrir recién ahí el siguiente problema.
 */
function fileReason(row: AgentBulkRowReport): string {
  const reason = row.issues
    .filter((issue) => issue.level === "error")
    .map((issue) => (issue.column === null ? issue.message : `${issue.column}: ${issue.message}`))
    .join(" · ");

  // Hoy no puede pasar: el informe deja `create` en `null` solo cuando hay un problema de nivel
  // `error`. Pero esa invariante vive en otro archivo, y una celda de motivo vacía sería justo la
  // que deja a alguien sin saber qué corregir, así que acá no se da por sentada.
  return reason === "" ? "La fila tiene errores en el archivo" : reason;
}

/**
 * Todas las filas que no quedaron cargadas, ordenadas por su línea del archivo.
 *
 * **El orden es el del archivo, no el de las clases.** Quien corrige va bajando por el CSV, y una
 * lista agrupada por origen lo haría saltar de la línea 4 a la 31 y volver a la 7.
 */
export function collectAgentBulkFailures({
  rows,
  skipped,
  stoppedAtLine,
}: AgentBulkFailuresInput): AgentBulkFailure[] {
  const byLine = new Map(rows.map((row) => [row.lineNumber, row]));
  const failures: AgentBulkFailure[] = [];

  // Las que el backend contestó que no entraron. El motivo es el suyo, sin reescribir: lo decidió
  // con el maestro de verdad delante, que es más de lo que sabía la revisión previa.
  for (const row of skipped) {
    failures.push({
      lineNumber: row.row_number,
      origin: "backend",
      reason: row.reason,
      cells: byLine.get(row.row_number)?.cells ?? EMPTY_CELLS,
    });
  }

  // Las que nunca viajaron porque la revisión las frenó. `create === null` es la misma condición con
  // la que la pantalla decidió no mandarlas, así que no hay forma de que las dos listas discrepen.
  for (const row of rows) {
    if (row.create !== null) continue;
    failures.push({
      lineNumber: row.lineNumber,
      origin: "file",
      reason: fileReason(row),
      cells: row.cells,
    });
  }

  // Las que quedaron del otro lado del corte. Se miran por número de línea y no contra lo creado
  // porque el backend devuelve los agentes sin su fila de origen: una vez creados ya no se puede
  // decir de qué línea salió cada uno.
  if (stoppedAtLine !== null) {
    const answered = new Set(skipped.map((row) => row.row_number));
    for (const row of rows) {
      if (row.create === null) continue;
      if (row.lineNumber < stoppedAtLine) continue;
      if (answered.has(row.lineNumber)) continue;
      failures.push({
        lineNumber: row.lineNumber,
        origin: "unsent",
        reason: UNSENT_REASON,
        cells: row.cells,
      });
    }
  }

  return failures.sort((a, b) => a.lineNumber - b.lineNumber);
}

/**
 * Los encabezados del archivo de fallidas: los de la plantilla, más el motivo.
 *
 * El motivo va **último y no primero** para que las cinco primeras columnas sigan siendo las de la
 * plantilla: así el lector de T-019 vuelve a leer este mismo archivo sin tocar nada —resuelve cada
 * columna por su nombre y solo exige que no falte ninguna de la plantilla—, que es lo que permite
 * corregir y recargar solo lo que no entró.
 */
export const AGENT_FAILURES_HEADERS = [...AGENT_TEMPLATE_HEADERS, "motivo"] as const;

/** Las filas del archivo de fallidas, en el orden de `AGENT_FAILURES_HEADERS`. */
export function agentBulkFailureRows(failures: readonly AgentBulkFailure[]): string[][] {
  return failures.map((failure) => [
    ...AGENT_TEMPLATE_HEADERS.map((column) => failure.cells[column]),
    failure.reason,
  ]);
}

/** El nombre del archivo, con el mismo criterio que la plantilla: legible y atado a la campaña. */
export function agentBulkFailuresFilename(campaignName: string): string {
  const slug = campaignName
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLocaleLowerCase("es")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

  return slug === "" ? "agentes-no-cargados.csv" : `agentes-no-cargados-${slug}.csv`;
}
