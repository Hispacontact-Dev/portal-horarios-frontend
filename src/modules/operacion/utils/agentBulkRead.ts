// Lectura y validación del archivo de carga masiva de agentes (T-019).
//
// Traduce lo que la plantilla de T-018 pide escribir —nombres de campaña y de actividad— a lo que el
// contrato espera —`campaign_id` y `allowed_activity_ids`—, y dice qué filas no van a entrar y por
// qué, **antes** de mandar nada.
//
// Las reglas de cada campo no se reescriben acá: las aplica `validateAgentForm`, el mismo validador
// del alta individual. Lo que esta capa agrega es lo que solo existe en un archivo: resolver nombres
// contra el catálogo, ubicar cada problema en su fila y su columna, y detectar los duplicados.
//
// Capa pura: recibe texto y catálogos, devuelve un informe. No sabe de archivos, de React ni de la
// red; el `FileReader` y las lecturas son de `hooks/useAgentBulkFile.ts`.

import type { Activity } from "../types/activity";
import type { Agent, AgentCreate } from "../types/agent";
import type { Campaign } from "../types/campaign";
import { ACTIVITY_SEPARATOR, AGENT_TEMPLATE_HEADERS } from "./agentBulkTemplate";
import { buildAgentCreate, validateAgentForm, type AgentFormValues } from "./agentForm";
import { parseCsv, type CsvRow } from "./csvRead";

export type AgentTemplateColumn = (typeof AGENT_TEMPLATE_HEADERS)[number];

/** Lo que se leyó en cada columna de una fila, sin tocar. */
export type AgentBulkCells = Record<AgentTemplateColumn, string>;

/**
 * Qué tan grave es un problema.
 *
 * `error` es la fila que **no va a entrar**; `warning` es la que entra pero queda incompleta. La
 * distinción importa porque el archivo no es todo o nada: lo que se advierte se carga igual.
 */
export type AgentBulkIssueLevel = "error" | "warning";

export interface AgentBulkIssue {
  /** La columna del archivo, o `null` cuando el problema es de la fila entera (un duplicado). */
  column: AgentTemplateColumn | null;
  level: AgentBulkIssueLevel;
  message: string;
}

/**
 * Las correcciones hechas en la vista previa, por línea y columna (T-020).
 *
 * **Se guardan aparte del archivo, no encima de él.** El texto leído queda intacto, así que una
 * corrección se puede revisar contra lo que decía el archivo y el informe se vuelve a derivar de
 * cero cada vez: la fila corregida se revalida con las mismas reglas que las demás, duplicados
 * incluidos, que es lo único que detecta que dos filas dejaron de chocar.
 */
export type AgentBulkEdits = ReadonlyMap<number, Partial<AgentBulkCells>>;

/** Identidad estable para la lectura sin correcciones, que es la del archivo recién elegido. */
const NO_EDITS: AgentBulkEdits = new Map();

export interface AgentBulkRowReport {
  /** La línea del archivo, con el encabezado como 1: es la que la persona ve en Excel. */
  lineNumber: number;
  /** Lo que dice la fila hoy: lo leído del archivo, con las correcciones ya aplicadas. */
  cells: AgentBulkCells;
  /** El alta lista para enviar, o `null` si la fila tiene algún error. */
  create: AgentCreate | null;
  issues: AgentBulkIssue[];
}

export interface AgentBulkSummary {
  valid: number;
  warning: number;
  error: number;
}

export interface AgentBulkFileReport {
  /**
   * Lo que impide leer el archivo: sin encabezados, vacío, o con columnas que no son las de la
   * plantilla. Con uno solo de estos no hay filas que mostrar, porque no se sabe qué es cada celda.
   */
  fileIssues: string[];
  rows: AgentBulkRowReport[];
  summary: AgentBulkSummary;
  /** Con qué se separaron las columnas, para explicarlo si el archivo salió de Excel. */
  delimiter: string;
}

/** El catálogo contra el que se valida. Una sola campaña por archivo. */
export interface AgentBulkContext {
  campaign: Campaign;
  /** Las actividades de esa campaña; se usan solo las habilitadas, igual que el alta. */
  activities: readonly Activity[];
  /**
   * Los agentes que ya existen en esa campaña, **activos e inactivos**: un agente inactivo sigue
   * ocupando el nombre, porque la unicidad del backend no mira el estado.
   */
  existingAgents: readonly Agent[];
}

/**
 * El texto reducido a lo que se compara: sin tildes, sin mayúsculas y con los espacios colapsados.
 *
 * Es la tolerancia acordada para esta tarea. Un archivo que pasó por Excel y por varias manos trae
 * "ATENCION", "Atención" y " atencion ", y las tres son la misma actividad: rechazarlas sería
 * corregir a quien escribió bien. Lo que la tolerancia **no** hace es adivinar: un nombre que no
 * está en el catálogo sigue siendo un error.
 *
 * **Solo para campañas, actividades y encabezados.** Para el nombre de un agente hay que usar
 * `comparableAgentName`, que replica la regla del backend en vez de esta tolerancia.
 */
export function comparableText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLocaleLowerCase("es")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * El nombre de un agente reducido a lo que el **backend** considera el mismo nombre.
 *
 * No es la tolerancia de `comparableText`, y la diferencia importa: el índice único de agentes usa
 * la collation `{ locale: "es", strength: 2 }` (`models/ops_agent.py`), que ignora las mayúsculas
 * pero **distingue las tildes**, y el servicio solo recorta los extremos del nombre. Para el backend
 * "carla gómez" y "Carla Gómez" son la misma persona, pero "Gomez" y "Gómez" son dos agentes
 * distintos, y "Ana  Pérez" con dos espacios es otro más.
 *
 * Sacarle las tildes acá haría que el archivo reportara duplicados que no existen y bloqueara filas
 * que el backend crearía sin problema: un falso positivo es peor que el 409 que el backend ya sabe
 * devolver, porque impide cargar algo que era válido.
 */
export function comparableAgentName(value: string): string {
  return value.trim().toLocaleLowerCase("es");
}

/**
 * Las actividades habilitadas indexadas por su nombre comparable.
 *
 * El valor es un arreglo y no una actividad porque la tolerancia puede empatar: "Atención" y
 * "atencion" son dos actividades distintas del catálogo que se comparan igual. Ahí no se elige una
 * —sería inventar cuál quiso decir la persona—, se reporta la ambigüedad.
 */
function indexActivities(activities: readonly Activity[]): Map<string, Activity[]> {
  const index = new Map<string, Activity[]>();

  for (const activity of activities) {
    if (!activity.is_enabled) continue;
    const key = comparableText(activity.name);
    const found = index.get(key);
    if (found === undefined) index.set(key, [activity]);
    else found.push(activity);
  }

  return index;
}

/** De qué columna cuelga cada error que devuelve el validador del alta. */
const FIELD_COLUMN: Record<keyof AgentFormValues, AgentTemplateColumn> = {
  full_name: "nombre_completo",
  campaign_id: "campana",
  allowed_activity_ids: "actividades",
  weekly_contracted_hours: "horas_semanales",
  user_id: "usuario",
};

/**
 * Qué actividades nombra la celda, y qué problemas trae nombrarlas así.
 *
 * Separadas por `ACTIVITY_SEPARATOR`, que es lo que la plantilla pide y lo que su panel explica.
 */
function resolveActivities(
  raw: string,
  index: Map<string, Activity[]>,
): { ids: string[]; issues: AgentBulkIssue[] } {
  const issues: AgentBulkIssue[] = [];
  const ids: string[] = [];

  const names = raw
    .split(ACTIVITY_SEPARATOR)
    .map((name) => name.trim())
    .filter((name) => name !== "");

  for (const name of names) {
    const found = index.get(comparableText(name)) ?? [];

    if (found.length === 0) {
      issues.push({
        column: "actividades",
        level: "error",
        message: `La actividad "${name}" no existe o está deshabilitada en la campaña`,
      });
      continue;
    }

    if (found.length > 1) {
      issues.push({
        column: "actividades",
        level: "error",
        message: `"${name}" coincide con más de una actividad de la campaña (${found
          .map((it) => it.name)
          .join(", ")}): renombralas para poder distinguirlas`,
      });
      continue;
    }

    const activity = found[0];
    // Repetir la misma actividad en la celda no es un error de datos: el backend recibiría el id dos
    // veces y la validación exige que *todas* existan, así que pasaría. Se deduplica y listo.
    if (activity !== undefined && !ids.includes(activity.id)) ids.push(activity.id);
  }

  return { ids, issues };
}

/**
 * Valida una fila suelta, sin mirar a las demás.
 *
 * **Se expone aparte a propósito**: T-020 deja corregir celdas en la vista previa y necesita
 * revalidar esa fila sin volver a leer el archivo. Los duplicados no entran acá porque dependen del
 * resto de las filas, y los recalcula `readAgentBulkFile`.
 */
export function validateAgentBulkRow(
  cells: AgentBulkCells,
  context: AgentBulkContext,
): { create: AgentCreate | null; issues: AgentBulkIssue[] } {
  const issues: AgentBulkIssue[] = [];
  const activityIndex = indexActivities(context.activities);

  // La campaña viaja en el archivo para que la fila se lea sola, pero la carga es de una campaña:
  // la elegida en la pantalla. Una fila de otra campaña se rechaza en vez de mudar al agente.
  const campaignCell = cells.campana.trim();
  const campaignMatches =
    campaignCell !== "" && comparableText(campaignCell) === comparableText(context.campaign.name);

  if (campaignCell === "") {
    issues.push({ column: "campana", level: "error", message: "Falta la campaña" });
  } else if (!campaignMatches) {
    issues.push({
      column: "campana",
      level: "error",
      message: `Esta carga es de ${context.campaign.name}: para cargar agentes de "${campaignCell}" usá un archivo aparte con esa campaña elegida`,
    });
  }

  const activities = resolveActivities(cells.actividades, activityIndex);
  issues.push(...activities.issues);

  // El usuario del portal no se puede verificar desde el cliente —el backend lo resuelve contra su
  // colección de usuarios— y la plantilla pide dejarlo vacío. Un valor acá haría que el backend
  // saltara la fila, así que se detiene antes de salir.
  if (cells.usuario.trim() !== "") {
    issues.push({
      column: "usuario",
      level: "error",
      message:
        "Dejá la columna de usuario vacía: el acceso al portal se vincula después, desde la edición del agente",
    });
  }

  const values: AgentFormValues = {
    full_name: cells.nombre_completo,
    campaign_id: campaignMatches ? context.campaign.id : "",
    allowed_activity_ids: activities.ids,
    weekly_contracted_hours: cells.horas_semanales,
    user_id: "",
  };

  for (const [field, message] of Object.entries(validateAgentForm(values))) {
    const column = FIELD_COLUMN[field as keyof AgentFormValues];

    // Ya se dijo por qué la campaña no resuelve; el "elegí la campaña" del formulario sería la misma
    // fila contada dos veces.
    if (column === "campana") continue;

    // La única regla del alta que no rige en el archivo: el formulario exige al menos una actividad,
    // pero el backend acepta la lista vacía. Acá entra y se avisa, porque a ese agente no se le va a
    // poder programar nada hasta que se le asigne alguna.
    //
    // **Solo si la celda venía vacía.** Si traía nombres y ninguno resolvió, el error ya lo dice y
    // esta advertencia sobraría: la fila no entra, así que prometerle un alta sería contradecirse.
    if (column === "actividades") {
      // La condición es "no hubo error de actividades", no "la celda estaba vacía": una celda con
      // solo separadores (`";;"`) tampoco nombra ninguna actividad y no produce error, así que
      // mirando el texto crudo esa fila se colaba como válida y se creaba sin actividades en
      // silencio, que es justo lo que esta advertencia existe para evitar.
      if (activities.issues.length === 0) {
        issues.push({
          column: "actividades",
          level: "warning",
          message:
            "El agente se va a crear sin actividades y no vas a poder programarlo hasta asignarle al menos una",
        });
      }
      continue;
    }

    issues.push({ column, level: "error", message });
  }

  const hasError = issues.some((issue) => issue.level === "error");

  return { create: hasError ? null : buildAgentCreate(values), issues };
}

/**
 * Si la fila no tiene tantas celdas como columnas el encabezado, y por qué suele pasar.
 *
 * **Es el error que no se puede deducir de ninguna celda.** Un valor con el delimitador adentro y sin
 * comillas —las horas escritas "37,5" en un archivo separado por comas, que es lo que produce Excel
 * en español— parte la fila en una celda de más y corre todas las siguientes: a partir de ahí cada
 * columna lee el valor de la anterior, y los errores que salen de ahí mandan a mirar la columna
 * equivocada. Por eso esta fila se reporta sola y no se validan sus celdas.
 */
function rowShapeIssue(
  row: CsvRow,
  columnCount: number,
  delimiter: string,
): AgentBulkIssue | null {
  if (row.cells.length === columnCount) return null;

  if (row.cells.length > columnCount) {
    return {
      column: null,
      level: "error",
      message: `La fila tiene ${row.cells.length} columnas y la plantilla tiene ${columnCount}. Suele pasar cuando una celda lleva un "${delimiter}" adentro y queda partida en dos: si son las horas, escribilas con punto (37.5) o poné el valor entre comillas.`,
    };
  }

  return {
    column: null,
    level: "error",
    message: `La fila tiene ${row.cells.length} columnas y la plantilla tiene ${columnCount}: faltan celdas. Revisá que no te hayas comido un separador.`,
  };
}

/** La fila con lo corregido encima de lo leído, columna por columna. */
function applyEdits(
  cells: AgentBulkCells,
  edited: Partial<AgentBulkCells> | undefined,
): AgentBulkCells {
  if (edited === undefined) return cells;

  return {
    nombre_completo: edited.nombre_completo ?? cells.nombre_completo,
    campana: edited.campana ?? cells.campana,
    actividades: edited.actividades ?? cells.actividades,
    horas_semanales: edited.horas_semanales ?? cells.horas_semanales,
    usuario: edited.usuario ?? cells.usuario,
  };
}

/** La fila tal como la nombran las columnas, a partir de dónde quedó cada una en el encabezado. */
function cellsOf(row: CsvRow, columnIndex: Record<AgentTemplateColumn, number>): AgentBulkCells {
  const read = (column: AgentTemplateColumn): string => row.cells[columnIndex[column]] ?? "";

  return {
    nombre_completo: read("nombre_completo"),
    campana: read("campana"),
    actividades: read("actividades"),
    horas_semanales: read("horas_semanales"),
    usuario: read("usuario"),
  };
}

/**
 * Agrega el duplicado a las filas que lo tienen.
 *
 * Son dos reglas con el mismo efecto —la fila no entra— y el backend las trata igual: la unicidad es
 * campaña más nombre, y ahí no distingue si el tocayo está en la base o tres filas más arriba del
 * mismo archivo. La comparación es la del backend (`comparableAgentName`), no la tolerante del
 * resto del archivo.
 *
 * Las dos filas repetidas se marcan, no solo la segunda: cuál sobra lo decide quien mira el archivo,
 * y señalar una sola haría pensar que la otra está bien.
 */
function markDuplicates(reports: AgentBulkRowReport[], context: AgentBulkContext): void {
  const takenInBase = new Set(
    context.existingAgents.map((agent) => comparableAgentName(agent.full_name)),
  );

  const linesByName = new Map<string, number[]>();
  for (const report of reports) {
    const key = comparableAgentName(report.cells.nombre_completo);
    if (key === "") continue;
    const found = linesByName.get(key);
    if (found === undefined) linesByName.set(key, [report.lineNumber]);
    else found.push(report.lineNumber);
  }

  for (const report of reports) {
    const key = comparableAgentName(report.cells.nombre_completo);
    if (key === "") continue;

    const sameName = linesByName.get(key) ?? [];
    const others = sameName.filter((line) => line !== report.lineNumber);

    if (others.length > 0) {
      report.issues.push({
        column: "nombre_completo",
        level: "error",
        message: `El nombre se repite en el archivo (también en ${
          others.length === 1 ? `la línea ${others[0]}` : `las líneas ${others.join(", ")}`
        })`,
      });
    }

    if (takenInBase.has(key)) {
      report.issues.push({
        column: "nombre_completo",
        level: "error",
        message: `Ya hay un agente con ese nombre en ${context.campaign.name}`,
      });
    }

    // El duplicado se descubre después de validar la fila suelta, así que el alta que ya se había
    // armado deja de valer.
    if (report.issues.some((issue) => issue.level === "error")) report.create = null;
  }
}

/**
 * Lee el archivo completo y dice qué entra, qué entra con reparos y qué no entra.
 *
 * El informe no se queda en el total: cada problema viaja con su línea y su columna, que es lo que
 * la tarea pide poder mostrar.
 *
 * Las correcciones de la vista previa entran acá y no en un camino aparte: una fila corregida se lee
 * y se valida igual que una que vino bien del archivo, y recién así los duplicados y el resumen
 * dicen la verdad sobre lo que hay ahora.
 */
export function readAgentBulkFile(
  text: string,
  context: AgentBulkContext,
  edits: AgentBulkEdits = NO_EDITS,
): AgentBulkFileReport {
  const table = parseCsv(text);
  const empty: AgentBulkSummary = { valid: 0, warning: 0, error: 0 };

  if (table.headers.length === 0) {
    return {
      fileIssues: ["El archivo está vacío"],
      rows: [],
      summary: empty,
      delimiter: table.delimiter,
    };
  }

  // Los encabezados se comparan con la misma tolerancia que los nombres: Excel y las manos de por
  // medio cambian mayúsculas y agregan espacios, y eso no cambia qué columna es cuál.
  const headerIndex = new Map<string, number>();
  table.headers.forEach((header, index) => {
    const key = comparableText(header);
    if (key !== "" && !headerIndex.has(key)) headerIndex.set(key, index);
  });

  const missing = AGENT_TEMPLATE_HEADERS.filter(
    (column) => !headerIndex.has(comparableText(column)),
  );

  if (missing.length > 0) {
    return {
      fileIssues: [
        `Al archivo le faltan columnas de la plantilla: ${missing.join(", ")}. Descargá la plantilla de nuevo y copiá tus filas ahí.`,
      ],
      rows: [],
      summary: empty,
      delimiter: table.delimiter,
    };
  }

  const columnIndex = {
    nombre_completo: headerIndex.get(comparableText("nombre_completo")) ?? 0,
    campana: headerIndex.get(comparableText("campana")) ?? 0,
    actividades: headerIndex.get(comparableText("actividades")) ?? 0,
    horas_semanales: headerIndex.get(comparableText("horas_semanales")) ?? 0,
    usuario: headerIndex.get(comparableText("usuario")) ?? 0,
  };

  if (table.rows.length === 0) {
    return {
      fileIssues: ["El archivo tiene los encabezados pero ninguna fila con datos"],
      rows: [],
      summary: empty,
      delimiter: table.delimiter,
    };
  }

  const reports: AgentBulkRowReport[] = table.rows.map((row) => {
    const cells = applyEdits(cellsOf(row, columnIndex), edits.get(row.lineNumber));
    const shape = rowShapeIssue(row, table.headers.length, table.delimiter);

    // Con las celdas corridas, lo que diga cada columna es de otra columna: se informa el corrimiento
    // y nada más, en vez de una lista de errores que apuntan al lugar equivocado.
    if (shape !== null) {
      return { lineNumber: row.lineNumber, cells, create: null, issues: [shape] };
    }

    const { create, issues } = validateAgentBulkRow(cells, context);
    return { lineNumber: row.lineNumber, cells, create, issues };
  });

  markDuplicates(reports, context);

  const summary = reports.reduce<AgentBulkSummary>(
    (acc, report) => {
      if (report.issues.some((issue) => issue.level === "error")) acc.error += 1;
      else if (report.issues.length > 0) acc.warning += 1;
      else acc.valid += 1;
      return acc;
    },
    { valid: 0, warning: 0, error: 0 },
  );

  return { fileIssues: [], rows: reports, summary, delimiter: table.delimiter };
}
