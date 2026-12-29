// Lógica pura del formulario de alta de un agente (T-015): qué se considera completo, qué rango
// aceptan las horas contratadas y a qué campo apunta cada error que devuelve el backend.
//
// Va acá y no en el hook por la misma razón que `agentsFilters.ts` y `agentsTable.ts`: son reglas
// que se prueban con valores, sin montar React ni tocar la red. El hook (`useAgentForm`) les pone
// estado y envío.

import type { AgentCreate } from "../types/agent";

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
