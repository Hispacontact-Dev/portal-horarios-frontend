// Lógica pura del formulario de alta de un agente (T-015): qué se considera completo, qué rango
// aceptan las horas contratadas y a qué campo apunta cada error que devuelve el backend.
//
// Va acá y no en el hook por la misma razón que `agentsFilters.ts` y `agentsTable.ts`: son reglas
// que se prueban con valores, sin montar React ni tocar la red. El hook (`useAgentForm`) les pone
// estado y envío.

import type { Agent, AgentCreate, AgentUpdate } from "../types/agent";

/**
 * Los valores del formulario. Todos son texto salvo la selección de actividades, porque es lo que
 * un `<input>` entrega y lo que hay que poder mostrar de vuelta tal como se tipeó.
 *
 * `weekly_contracted_hours` es `string` a propósito: el campo vacío, el `0` y el `"4,5"` a medio
 * escribir son tres cosas distintas que un `number` no puede representar sin inventar un valor.
 */
export interface AgentFormValues {
  full_name: string;
  campaign_id: string;
  allowed_activity_ids: readonly string[];
  weekly_contracted_hours: string;
  /** Vacío es "sin usuario de portal": viaja como `null` (C-06 sigue abierta). */
  user_id: string;
}

export type AgentFormField = keyof AgentFormValues;

/** Un mensaje por campo con problema. Un campo sin entrada es un campo sin error. */
export type AgentFormErrors = Partial<Record<AgentFormField, string>>;

/**
 * El rango de horas semanales contratadas que acepta el alta.
 *
 * El backend solo exige `> 0`, sin máximo: este tope es una regla de la pantalla, acordada con el
 * usuario para T-015, que evita el error de tipeo de dos dígitos de más. El mínimo de 1 descarta
 * el `0` y los valores de relleno, y el decimal sigue permitido porque hay jornadas de media hora.
 */
export const MIN_WEEKLY_HOURS = 1;
export const MAX_WEEKLY_HOURS = 60;

/** Lo que el backend acepta en `full_name` (`Field(min_length=1, max_length=120)`). */
const MAX_FULL_NAME_LENGTH = 120;

export const EMPTY_AGENT_FORM_VALUES: AgentFormValues = {
  full_name: "",
  campaign_id: "",
  allowed_activity_ids: [],
  weekly_contracted_hours: "",
  user_id: "",
};

/** Un número con decimales opcionales, escritos con coma o con punto. */
const HOURS_PATTERN = /^\d+(?:[.,]\d+)?$/;

/**
 * Las horas tal como las entiende el contrato, o `null` si lo tipeado no es un número.
 *
 * La coma se acepta y se traduce: en español es el separador decimal natural, y rechazar "42,5"
 * sería corregir a quien escribió bien.
 */
export function parseWeeklyHours(raw: string): number | null {
  const trimmed = raw.trim();
  if (!HOURS_PATTERN.test(trimmed)) return null;

  const parsed = Number(trimmed.replace(",", "."));
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Lo que falta o está mal antes de salir a la red.
 *
 * Valida lo que se puede saber sin preguntar: obligatorios, largo del nombre y rango de horas. Lo
 * que solo sabe el servidor —si la campaña sigue habilitada, si las actividades son de esa campaña,
 * si el usuario existe— no se adivina acá: llega como error de la respuesta y lo reparte
 * `agentFormFieldForServerMessage`.
 */
export function validateAgentForm(values: AgentFormValues): AgentFormErrors {
  const errors: AgentFormErrors = {};

  const fullName = values.full_name.trim();
  if (fullName === "") {
    errors.full_name = "El nombre del agente es obligatorio";
  } else if (fullName.length > MAX_FULL_NAME_LENGTH) {
    errors.full_name = `El nombre no puede pasar de ${MAX_FULL_NAME_LENGTH} caracteres`;
  }

  if (values.campaign_id === "") {
    errors.campaign_id = "Elegí la campaña del agente";
  }

  // Al menos una actividad: un agente sin ninguna no se puede programar en la grilla, que es para
  // lo que se lo está dando de alta. El backend acepta la lista vacía, así que la regla es de esta
  // pantalla.
  if (values.allowed_activity_ids.length === 0) {
    errors.allowed_activity_ids = "Elegí al menos una actividad que el agente pueda realizar";
  }

  const hours = parseWeeklyHours(values.weekly_contracted_hours);
  if (values.weekly_contracted_hours.trim() === "") {
    errors.weekly_contracted_hours = "Las horas semanales contratadas son obligatorias";
  } else if (hours === null) {
    errors.weekly_contracted_hours = "Escribí las horas en números, por ejemplo 42 o 42,5";
  } else if (hours < MIN_WEEKLY_HOURS || hours > MAX_WEEKLY_HOURS) {
    errors.weekly_contracted_hours = `Las horas tienen que estar entre ${MIN_WEEKLY_HOURS} y ${MAX_WEEKLY_HOURS}`;
  }

  return errors;
}

/**
 * El cuerpo que espera `POST /agentes`, armado con valores ya validados.
 *
 * Se llama después de `validateAgentForm`: si las horas no son un número, acá ya no hay forma de
 * representarlo, así que caen en `0` y el esquema de `createAgent` lo detiene antes de la red.
 */
export function buildAgentCreate(values: AgentFormValues): AgentCreate {
  const userId = values.user_id.trim();

  return {
    full_name: values.full_name.trim(),
    campaign_id: values.campaign_id,
    allowed_activity_ids: [...values.allowed_activity_ids],
    weekly_contracted_hours: parseWeeklyHours(values.weekly_contracted_hours) ?? 0,
    // `null` y no `""`: el contrato distingue al agente sin acceso al portal del que tiene un
    // identificador vacío, que no existe.
    user_id: userId === "" ? null : userId,
  };
}

/**
 * A qué campo pertenece un error que contestó el backend.
 *
 * El backend manda el motivo como texto en `detail`, sin nombre de campo, así que la única señal es
 * el mensaje. Son cuatro mensajes fijos, uno por error de negocio del alta, y se reconocen por la
 * parte que no cambia:
 *
 * - 409 "Ya existe un agente con ese nombre en la campaña" → nombre
 * - 422 "Alguna de las actividades indicadas no existe o no pertenece a la campaña del agente"
 * - 422 "El usuario indicado no existe"
 * - 422 "La campaña indicada no existe o está deshabilitada"
 *
 * El orden importa: el mensaje del nombre duplicado también dice "campaña", así que se prueba antes
 * que el de la campaña inválida. Lo que no coincide con ninguno devuelve `null` y se muestra como
 * error del formulario, no colgado de un campo que quizá esté bien. Es el mismo recurso que usa
 * `useCatalogDisable` del portal de Junta, que también reconoce su 409 por el texto.
 */
const SERVER_MESSAGE_FIELDS: ReadonlyArray<{ field: AgentFormField; pattern: RegExp }> = [
  { field: "full_name", pattern: /ese nombre/i },
  { field: "allowed_activity_ids", pattern: /actividades/i },
  { field: "user_id", pattern: /usuario/i },
  { field: "campaign_id", pattern: /campa/i },
];

export function agentFormFieldForServerMessage(message: string): AgentFormField | null {
  const match = SERVER_MESSAGE_FIELDS.find((it) => it.pattern.test(message));
  return match?.field ?? null;
}

/**
 * Los valores del formulario para editar a un agente que ya existe (T-016).
 *
 * Las horas vuelven a texto con `String`, que para un entero da `"42"` y para una fracción `"42.5"`:
 * es lo que se tipeó, no un decimal de relleno. `null` en `user_id` es el campo vacío, que es
 * exactamente lo que `buildAgentCreate` vuelve a traducir a `null` al guardar.
 */
export function valuesFromAgent(agent: Agent): AgentFormValues {
  return {
    full_name: agent.full_name,
    campaign_id: agent.campaign_id,
    allowed_activity_ids: [...agent.allowed_activity_ids],
    weekly_contracted_hours: String(agent.weekly_contracted_hours),
    user_id: agent.user_id ?? "",
  };
}

/** Dos listas de ids con los mismos elementos, sin importar el orden. */
function sameIds(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const inB = new Set(b);
  return a.every((id) => inB.has(id));
}

/**
 * Solo lo que cambió, que es lo que `PUT /agentes/{id}` espera.
 *
 * El `PUT` es una edición parcial y la diferencia importa en un campo: `user_id: null` **enviado**
 * desvincula al agente del portal, y **omitido** no lo toca (así lo documenta `AgentUpdate` en el
 * backend). Mandar todo el formulario en cada guardado convertiría cualquier edición en una
 * reescritura completa, y de paso pisaría lo que otra persona hubiera cambiado mientras tanto.
 *
 * `status` nunca sale de acá: activar e inactivar es T-017 y tiene su propia confirmación.
 */
export function buildAgentUpdate(values: AgentFormValues, original: Agent): AgentUpdate {
  const changes: AgentUpdate = {};

  const fullName = values.full_name.trim();
  if (fullName !== original.full_name) changes.full_name = fullName;

  if (values.campaign_id !== original.campaign_id) changes.campaign_id = values.campaign_id;

  if (!sameIds(values.allowed_activity_ids, original.allowed_activity_ids)) {
    changes.allowed_activity_ids = [...values.allowed_activity_ids];
  }

  const hours = parseWeeklyHours(values.weekly_contracted_hours);
  if (hours !== null && hours !== original.weekly_contracted_hours) {
    changes.weekly_contracted_hours = hours;
  }

  const userId = values.user_id.trim() === "" ? null : values.user_id.trim();
  if (userId !== original.user_id) changes.user_id = userId;

  return changes;
}

/** Si hay algo que guardar. Un `PUT` sin cambios es una escritura y una entrada de auditoría de más. */
export function hasAgentChanges(values: AgentFormValues, original: Agent): boolean {
  return Object.keys(buildAgentUpdate(values, original)).length > 0;
}

/**
 * Las actividades que la edición le **quita** al agente.
 *
 * Son las que disparan el aviso de impacto: una actividad que deja de estar habilitada no se puede
 * volver a programar, y la que ya está programada queda apuntando a algo que el agente ya no puede
 * hacer. Las que se agregan no necesitan aviso, porque no invalidan nada.
 */
export function removedActivityIds(
  values: AgentFormValues,
  original: Agent,
): string[] {
  const kept = new Set(values.allowed_activity_ids);
  return original.allowed_activity_ids.filter((id) => !kept.has(id));
}
