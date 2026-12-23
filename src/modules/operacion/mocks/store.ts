// Estado mutable del mock.
//
// Vive en memoria y se reinicia al recargar la página. `AGENTS.md` admite que el frontend persista
// una sola cosa por su cuenta, la sesión, así que acá no hay `localStorage` ni nada equivalente.
// El único requisito es que una escritura se vea en la lectura siguiente: sin eso, "con el flag
// activo el módulo funciona completo" (T-006) sería falso.

import { opsMocksAgentCount } from "../utils/feature-flag";
import type { AbsenceStatus } from "../types/absenceStatus";
import type { Activity } from "../types/activity";
import type { Agent } from "../types/agent";
import type { Campaign } from "../types/campaign";
import type { DayProgram } from "../types/program";
import type { OpsChangeRecord, OpsEntityType } from "../types/history";
import type { OpsNotification } from "../types/notification";
import type { WeekPublication } from "../types/publication";
import type { Rest } from "../types/rest";
import type { MockShiftAssignment } from "./assignments";
import { buildSeedDayPrograms } from "./generators/week";
import type { AuditFields } from "../types/primitives";
import { mockError } from "./http";
import { SEED_ABSENCE_STATUSES } from "./seed/absenceStatuses";
import { SEED_ACTIVITIES } from "./seed/activities";
import { buildSeedAgents } from "./seed/agents";
import { buildSeedHistory } from "./seed/history";
import { buildSeedNotifications } from "./seed/notifications";
import { buildSeedPublications } from "./seed/publications";
import { buildSeedRests } from "./seed/rests";
import {
  SEED_SHIFT_TEMPLATES,
  buildSeedShiftAssignments,
  type StoredShiftTemplate,
} from "./seed/shifts";
import { seedWeeks } from "./seed/weeks";
import { SEED_CAMPAIGNS } from "./seed/campaigns";

const ACTOR_ID = "u_planeacion";

interface OpsMockState {
  campaigns: Campaign[];
  activities: Activity[];
  absenceStatuses: AbsenceStatus[];
  agents: Agent[];
  rests: Rest[];
  // Sin `agents_using`: es derivado y lo agregan los handlers al responder.
  shiftTemplates: StoredShiftTemplate[];
  shiftAssignments: MockShiftAssignment[];
  dayPrograms: DayProgram[];
  publications: WeekPublication[];
  history: OpsChangeRecord[];
  notifications: OpsNotification[];
}

function seed(): OpsMockState {
  // Los agentes se arman primero porque de ellos cuelgan los descansos: sembrar un descanso de
  // un agente que no existe sería un dato que el backend nunca podría devolver.
  const agents = buildSeedAgents(opsMocksAgentCount());
  const campaigns = SEED_CAMPAIGNS.map((campaign) => ({ ...campaign }));
  const weeks = seedWeeks();
  const rests = buildSeedRests(agents, weeks);
  const activities = SEED_ACTIVITIES.map((activity) => ({ ...activity }));
  const shiftAssignments = buildSeedShiftAssignments(agents, campaigns, rests, weeks);

  // Las fixtures se clonan: son constantes de módulo, y una escritura que las mutara en el lugar
  // dejaría el "estado inicial" distinto después del primer reinicio del store.
  return {
    campaigns,
    activities,
    absenceStatuses: SEED_ABSENCE_STATUSES.map((status) => ({ ...status })),
    // `buildSeedAgents` ya devuelve objetos nuevos, así que no hace falta clonarlos aparte.
    agents,
    rests,
    shiftTemplates: SEED_SHIFT_TEMPLATES.map((template) => ({ ...template })),
    // Las jornadas se arman después de los descansos a propósito: el descanso le gana al turno, así
    // que un día de descanso queda sin jornada asignada.
    shiftAssignments,
    dayPrograms: buildSeedDayPrograms({
      agents,
      campaigns,
      activities,
      rests,
      assignments: shiftAssignments,
      weeks,
    }),
    publications: buildSeedPublications(weeks),
    history: buildSeedHistory(),
    notifications: buildSeedNotifications(),
  };
}

let state: OpsMockState | null = null;
let sequence = 0;

/** El estado, sembrado la primera vez que alguien lo pide. */
export function store(): OpsMockState {
  if (state === null) state = seed();
  return state;
}

/**
 * Vuelve el store a las fixtures.
 *
 * Lo usa el auto-chequeo antes de correr: sus filas incluyen altas, y sin reiniciar, cada recarga
 * del panel dejaría una campaña más y el conteo de la primera fila cambiaría solo. Un chequeo que
 * no da el mismo resultado dos veces no verifica nada.
 */
export function resetOpsMockStore(): void {
  state = seed();
  sequence = 0;
}

export function nextId(prefix: string): string {
  sequence += 1;
  return `${prefix}_mock_${sequence}`;
}

// El contrato pide el timestamp completo y sin zona ("2026-01-04T19:00:00", Anexo A §2), que es lo
// que devuelve el backend; `toISOString()` pelado agregaría milisegundos y la `Z`.
function now(): string {
  return new Date().toISOString().slice(0, 19);
}

export function auditOnCreate(): AuditFields {
  return { created_at: now(), created_by: ACTOR_ID, updated_at: null, updated_by: null };
}

export function auditOnUpdate(): Pick<AuditFields, "updated_at" | "updated_by"> {
  return { updated_at: now(), updated_by: ACTOR_ID };
}

// Mismo criterio que la collation del backend (`{"locale": "es", "strength": 2}`): **insensible a
// mayúsculas y sensible a tildes**. `toLocaleLowerCase` no saca las tildes, que es justo lo que se
// quiere: "Campaña" y "Campana" son dos nombres distintos. Comparar distinto acá daría falsos 409 y,
// peor, falsos éxitos en un alta que el backend va a rechazar.
function comparableName(name: string): string {
  return name.trim().toLocaleLowerCase("es");
}

/**
 * Lanza el 409 de nombre duplicado si `name` ya está tomado. `ignoreId` excluye a la propia entrada
 * cuando la operación es una edición y el nombre no cambió.
 */
export function assertUniqueName(
  entries: readonly { id: string; name: string }[],
  name: string,
  detail: string,
  ignoreId?: string,
): void {
  const taken = entries.some(
    (entry) => entry.id !== ignoreId && comparableName(entry.name) === comparableName(name),
  );
  if (taken) throw mockError(409, detail);
}

/** Busca por id o lanza el 404 del backend. */
export function findOr404<T extends { id: string }>(
  entries: readonly T[],
  id: string,
  detail: string,
): T {
  const found = entries.find((entry) => entry.id === id);
  if (found === undefined) throw mockError(404, detail);
  return found;
}

/**
 * La campaña de una **referencia**: tiene que existir y estar habilitada, o es 422.
 *
 * No es `findOr404` a propósito. Para el backend una campaña que no sirve no es un recurso que
 * falta, es una referencia inservible, y no distingue "no existe" de "está deshabilitada" porque
 * para quien llama son la misma señal (`InvalidCampaignError`, acuerdo §7.4). El 404 queda para
 * cuando la campaña **es** el recurso pedido, como en `PUT /campanas/{id}`.
 */
export function requireUsableCampaign(campaignId: string): Campaign {
  const campaign = store().campaigns.find((entry) => entry.id === campaignId);
  if (campaign === undefined || !campaign.is_enabled) {
    throw mockError(422, "La campaña indicada no existe o está deshabilitada");
  }
  return campaign;
}

/** Reemplaza una entrada en su lugar, para que el orden de la lista no cambie al editar. */
export function replace<T extends { id: string }>(entries: T[], updated: T): T {
  entries[entries.findIndex((entry) => entry.id === updated.id)] = updated;
  return updated;
}

/**
 * Deja un registro en el historial.
 *
 * El backend lo escribe en la misma transacción que el cambio, así que acá se llama desde el
 * handler que escribió. Hoy lo llaman el guardado de la grilla y la publicación, que son los dos
 * casos donde el historial es parte de lo que el brief §12 pide mirar; las escrituras de catálogos
 * todavía no lo alimentan en el mock.
 */
export function recordHistory(
  entityType: OpsEntityType,
  entityId: string,
  action: string,
  changes: OpsChangeRecord["changes"],
): void {
  const { history } = store();
  history.push({
    id: nextId("h"),
    entity_type: entityType,
    entity_id: entityId,
    action,
    actor_id: ACTOR_ID,
    actor_name: "Planeación",
    changes,
    occurred_at: new Date().toISOString().slice(0, 19),
  });
}
