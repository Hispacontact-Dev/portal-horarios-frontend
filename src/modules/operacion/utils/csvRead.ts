// Lectura de un CSV a filas de texto (T-019).
//
// **Por qué un parser propio y no `split(",")`**: la plantilla de T-018 lleva los nombres de las
// actividades en una sola celda, y un nombre de campaña o de actividad puede traer una coma. Partir
// por coma rompería esas filas sin avisar, que es justo lo que esta tarea existe para evitar.
//
// **Por qué no una librería**: el proyecto fija `fetch` nativo y nada de dependencias sin
// justificación (constitución §1), y lo que hace falta leer es el archivo que este mismo módulo
// genera. Escribir .xlsx tampoco está: `agentBulkTemplate.ts` descarga CSV.
//
// Capa pura: recibe texto y devuelve filas. No sabe de archivos, de React ni de agentes.

/** Una fila del archivo, con dónde estaba para poder señalarla. */
export interface CsvRow {
  /**
   * El número de línea en el archivo, con el encabezado como 1.
   *
   * Es lo que la persona ve en Excel, así que es lo que hay que decirle. No coincide con el índice
   * de la fila cuando hay filas en blanco en el medio, y por eso viaja con la fila en vez de
   * calcularse después.
   */
  lineNumber: number;
  cells: string[];
}

export interface CsvTable {
  /** La primera fila con contenido: los encabezados, tal como venían. */
  headers: string[];
  /** Las filas de datos. Las que están completamente en blanco quedan afuera. */
  rows: CsvRow[];
  /** Con qué se separaron las columnas, para poder explicarlo si el archivo salió raro. */
  delimiter: string;
}

/**
 * Con qué se separan las columnas, mirando solo la primera línea.
 *
 * Excel guarda con `;` cuando la configuración regional usa la coma como separador decimal, que es
 * el caso en español. El archivo que descarga `downloadCsv` sale con `,`, así que los dos aparecen
 * en la práctica: el que vuelve de Excel y el que nunca se abrió. Se decide por mayoría en el
 * encabezado, donde no hay datos que confundan la cuenta.
 *
 * El `;` que separa actividades **no** interfiere: va dentro de una celda de datos, no del
 * encabezado. Y si el delimitador terminara siendo `;`, esa celda viene entrecomillada —Excel la
 * entrecomilla al guardar, porque contiene el delimitador— y el escaneo la respeta.
 */
function detectDelimiter(text: string): string {
  let commas = 0;
  let semicolons = 0;
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];

    if (quoted) {
      if (char === '"') {
        // `""` es una comilla literal, no el cierre de la celda.
        if (text[index + 1] === '"') index += 1;
        else quoted = false;
      }
      continue;
    }

    if (char === '"') {
      quoted = true;
      continue;
    }
    if (char === "\n") break;
    if (char === ",") commas += 1;
    else if (char === ";") semicolons += 1;
  }

  return semicolons > commas ? ";" : ",";
}

/** Si la fila no tiene nada en ninguna celda: en Excel es una fila que quedó de más. */
function isBlank(cells: readonly string[]): boolean {
  return cells.every((cell) => cell.trim() === "");
}

/**
 * Las filas del CSV, respetando las celdas entrecomilladas.
 *
 * Recorre carácter por carácter en vez de partir por líneas porque una celda entrecomillada puede
 * contener un salto de línea, y ahí "una línea" deja de ser "una fila". El contador de líneas avanza
 * también dentro de las comillas, para que la fila siguiente siga sabiendo dónde está.
 */
function scanRows(text: string, delimiter: string): CsvRow[] {
  const rows: CsvRow[] = [];
  let cells: string[] = [];
  let value = "";
  let quoted = false;
  let line = 1;
  let rowLine = 1;
  // Si la fila en curso tiene algo —aunque sea una celda vacía entrecomillada o un delimitador—,
  // para distinguir el final del archivo de una fila que todavía no empezó.
  let started = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];

    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          value += '"';
          index += 1;
        } else {
          quoted = false;
        }
        continue;
      }
      if (char === "\n") line += 1;
      value += char;
      continue;
    }

    if (char === '"') {
      quoted = true;
      started = true;
      continue;
    }

    if (char === delimiter) {
      cells.push(value);
      value = "";
      started = true;
      continue;
    }

    if (char === "\n") {
      cells.push(value);
      if (!isBlank(cells)) rows.push({ lineNumber: rowLine, cells });
      cells = [];
      value = "";
      started = false;
      line += 1;
      rowLine = line;
      continue;
    }

    value += char;
    started = true;
  }

  // La última fila, cuando el archivo no termina en salto de línea.
  if (started || value !== "" || cells.length > 0) {
    cells.push(value);
    if (!isBlank(cells)) rows.push({ lineNumber: rowLine, cells });
  }

  return rows;
}

/**
 * El CSV como encabezados más filas.
 *
 * El BOM se saca antes de todo: `downloadCsv` lo escribe para que Excel respete los acentos, y si
 * quedara pegado al primer encabezado ninguna columna coincidiría. Los finales de línea se
 * normalizan para no tener que distinguir CRLF de LF en cada paso del escaneo.
 */
export function parseCsv(text: string): CsvTable {
  const clean = text.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  const delimiter = detectDelimiter(clean);
  const rows = scanRows(clean, delimiter);
  const [header, ...rest] = rows;

  return { headers: header?.cells ?? [], rows: rest, delimiter };
}
