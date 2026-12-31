// Auto-chequeo del mock: qué rutas ejercita cada sub-pestaña y qué contestaron.
//
// Existe porque el módulo todavía no tiene pantallas (T-006 llega antes que BL-02), así que no hay
// dónde ver si una ruta mockeada responde lo que el contrato pide. Cada chequeo llama a la función
// de servicio de verdad, no al mock por abajo: así pasa por `opsFetch`, por `normalizeOpsPayload` y
// por el esquema de T-004, que es lo único que garantiza "mismo contrato que la API real".
//
// Es instrumental y se va junto con `OpsSectionPlaceholder` y `useOpsSectionProbe` cuando cada
// sub-pestaña tenga su vista.

import { ApiError } from "@/lib/api/client";
import { addDays, addWeeks, datesInRange, mondayOf, toISODate } from "@/lib/utils/week";

import { buildCoverageTable } from "../engine/coverage";
import { applyDraft, dayKey } from "../engine/draft";
import { paintRange } from "../engine/paint";
import { dayScheduledHours } from "../engine/hours";
import { buildDayCells } from "../engine/program";
import { isAlignedToSlot } from "../engine/slots";
import { minutesOf } from "../engine/time";

import {
  createAbsenceStatus,
  listAbsenceStatuses,
  updateAbsenceStatus,
} from "../api/absenceStatuses";
import {
  bulkCreateActivities,
  createActivity,
  getActivityTemplate,
  listActivities,
  updateActivity,
} from "../api/activities";
import {
  bulkCreateAgents,
  createAgent,
  getAgent,
  listAgents,
  updateAgent,
} from "../api/agents";
import { createCampaign, listCampaigns, updateCampaign } from "../api/campaigns";
import { getCoverage } from "../api/coverage";
import { listOpsHistory } from "../api/history";
import { listOpsNotifications, markOpsNotificationRead } from "../api/notifications";
import { getWeekProgram, saveDayProgram } from "../api/program";
import { getWeekPublication, publishWeek } from "../api/publications";
import { assignRests, deleteRest, listRests, moveRest, updateRest } from "../api/rests";
import {
  assignShift,
  removeShifts,
  createShiftTemplate,
  disableShiftTemplate,
  enableShiftTemplate,
  listShiftTemplates,
  updateShiftTemplate,
} from "../api/shifts";
import type { Agent } from "../types/agent";
import type { ShiftTemplate } from "../types/shift";
import type { Campaign } from "../types/campaign";
import type {
  DayProgram,
  ProgramCellContent,
  ProgramSegment,
  WeekProgram,
} from "../types/program";
import { programGridRows } from "../utils/programGrid";
import type { ProbeableSectionKey } from "../utils/sections";
import { resetOpsMockStore } from "./store";

export interface OpsMockCheckResult {
  /** El método y la ruta, como los nombra el Anexo A. */
  label: string;
  ok: boolean;
  /** El resumen de lo que contestó, o el error si falló. */
  detail: string;
}

interface OpsMockCheck {
  label: string;
  /** Devuelve el resumen de lo que contestó. Lanzar es fallar: lo reporta el corredor. */
  run: (signal: AbortSignal) => Promise<string>;
}

function records(items: readonly unknown[]): string {
  return `${items.length} ${items.length === 1 ? "registro" : "registros"}`;
}

// Las sub-pestañas que necesitan una campaña elegida no pueden inventar un id: piden el catálogo y
// usan la primera, igual que haría la pantalla con su selector.
async function firstCampaign(signal: AbortSignal): Promise<Campaign> {
  const campaigns = await listCampaigns(signal);
  const first = campaigns[0];
  if (first === undefined) throw new Error("No hay campañas: sin eso esta sección no puede cargar");
  return first;
}

// La plantilla que dejó el alta de esta misma sección. Los chequeos de turnos se encadenan sobre
// ella en vez de tocar las de la fixture, que son las que usan las jornadas sembradas.
async function probeShiftTemplate(signal: AbortSignal): Promise<ShiftTemplate> {
  const templates = await listShiftTemplates(signal);
  const probe = templates.find((it) => it.name === PROBE_NAME);
  if (probe === undefined) throw new Error("No quedó la plantilla del alta anterior");
  return probe;
}

function currentMonday(): string {
  return toISODate(mondayOf(new Date()));
}

// La semana anterior nace publicada en la fixture: es la grilla de solo lectura.
function previousMonday(): string {
  return toISODate(addWeeks(mondayOf(new Date()), -1));
}

// Para el chequeo del 422: el contrato exige el lunes, así que cualquier otro día tiene que caer.
function martesDeEstaSemana(): string {
  return toISODate(addDays(mondayOf(new Date()), 1));
}

const WEEKLY_REST_STATUS = "st_descanso";

/** Los cinco filtros del brief §8, todos en "sin filtro" salvo los dos obligatorios. */
function noFilters(campaignId: string, weekStart: string) {
  return {
    campaign_id: campaignId,
    week_start: weekStart,
    date: null,
    agent_id: null,
    activity_id: null,
  };
}

/**
 * Comprueba las reglas que el generador de semanas no puede romper sin invalidar las pantallas que
 * se construyan sobre él. Devuelve el primer incumplimiento, o `null` si la semana está sana.
 *
 * Son las mismas que el backend valida con un 422, así que una fixture que las viole haría pasar
 * por buena una grilla que contra el backend real fallaría al guardar.
 */
function weekInvariant(week: WeekProgram, agents: readonly Agent[]): string | null {
  for (const row of week.agents) {
    if (row.days.length !== 7) return `${row.full_name} tiene ${row.days.length} días y no 7`;
    const agent = agents.find((it) => it.id === row.agent_id);

    for (const day of row.days) {
      let previousEnd = 0;

      for (const segment of day.segments) {
        const start = minutesOf(segment.start);
        const end = minutesOf(segment.end);

        if (end <= start) return `tramo invertido en ${row.full_name} ${day.date}`;
        if (start < previousEnd) return `tramos solapados en ${row.full_name} ${day.date}`;
        previousEnd = end;

        // Alineación a la franja de la campaña: el backend rechaza con 422 un tramo desalineado.
        const operatingRange = { start: week.operating_start, end: week.operating_end };
        if (
          !isAlignedToSlot(segment.start, operatingRange, week.slot_minutes) ||
          !isAlignedToSlot(segment.end, operatingRange, week.slot_minutes)
        ) {
          return `tramo desalineado de la franja en ${row.full_name} ${day.date}`;
        }

        // Dentro de la jornada, cuando hay jornada. El descanso ocupa el día operativo completo y
        // va sin turno, así que ese caso se mide contra el rango de la campaña.
        const bounds = day.shift ?? { start: week.operating_start, end: week.operating_end };
        if (start < minutesOf(bounds.start) || end > minutesOf(bounds.end)) {
          return `tramo fuera de la jornada en ${row.full_name} ${day.date}`;
        }

        if (
          segment.content.kind === "activity" &&
          agent !== undefined &&
          !agent.allowed_activity_ids.includes(segment.content.activity_id)
        ) {
          return `${row.full_name} tiene programada ${segment.content.activity_id}, que no es suya`;
        }
      }
    }
  }
  return null;
}

/**
 * Un chequeo que pasa solo si la llamada **falla** con el status esperado.
 *
 * Los conflictos del contrato (el 409 de duplicado, el de concurrencia de la grilla) son parte de
 * lo que las pantallas tienen que saber manejar, así que el mock los tiene que producir de verdad y
 * acá se comprueba que llegan — con el copy que va a leer la persona.
 */
async function expectFailure(
  status: number,
  call: () => Promise<unknown>,
  /**
   * Fragmento que el mensaje tiene que contener. Hace falta cuando el status solo no alcanza: un
   * 422 del mock y el `OpsContractError` de un payload mal formado llegan con el mismo status, y
   * sin mirar el texto el chequeo pasaría por el motivo equivocado.
   */
  mustInclude?: string,
): Promise<string> {
  try {
    await call();
  } catch (err) {
    if (!(err instanceof ApiError) || err.status !== status) throw err;
    if (mustInclude !== undefined && !err.message.includes(mustInclude)) {
      throw new Error(`Llegó ${status} pero por otro motivo: ${err.message}`);
    }
    return `${status} · ${err.message}`;
  }
  throw new Error(`Se esperaba ${status} y la llamada salió bien`);
}

/** El primer día con jornada y programación de la semana en curso: el que los chequeos editan. */
async function programmedDay(signal: AbortSignal) {
  const campaign = await firstCampaign(signal);
  const week = await getWeekProgram(noFilters(campaign.id, currentMonday()), signal);
  for (const row of week.agents) {
    const day = row.days.find((it) => it.shift !== null && it.segments.length > 0);
    if (day !== undefined) return { campaign, agentId: row.agent_id, day };
  }
  throw new Error("La semana en curso no tiene ningún día con jornada programada");
}

// Nombre de las entradas que crean los chequeos de escritura: sirve igual para una campaña, una
// actividad o un estado. El store se reinicia en cada corrida, así que no se acumulan.
const PROBE_NAME = "Chequeo T-006";

const CHECKS_BY_SECTION: Record<ProbeableSectionKey, OpsMockCheck[]> = {
  agentes: [
    {
      label: "GET /agentes",
      run: async (signal) => records(await listAgents({ campaign_id: null, status: null }, signal)),
    },
    {
      label: "GET /agentes?campaign_id=&status=",
      run: async (signal) => {
        const all = await listAgents({ campaign_id: null, status: null }, signal);
        const campaign = await firstCampaign(signal);
        const filtered = await listAgents({ campaign_id: campaign.id, status: "active" }, signal);

        // Que el filtro devuelva algo no prueba que filtre: se comprueba que recortó y que todo lo
        // que vino cumple las dos condiciones. Un filtro ignorado devolvería la lista entera.
        if (filtered.length >= all.length) throw new Error("El filtro no recortó la lista");
        const intruso = filtered.find(
          (it) => it.campaign_id !== campaign.id || it.status !== "active",
        );
        if (intruso !== undefined) throw new Error(`Se filtró mal: entró ${intruso.full_name}`);

        return `${filtered.length} de ${all.length} · ${campaign.name} activos`;
      },
    },
    {
      label: "GET /agentes/{id}",
      run: async (signal) => {
        const agents = await listAgents({ campaign_id: null, status: null }, signal);
        const first = agents[0];
        if (first === undefined) throw new Error("No hay agentes que pedir por id");
        return (await getAgent(first.id, signal)).full_name;
      },
    },
    {
      label: "POST /agentes",
      run: async (signal) => {
        const campaign = await firstCampaign(signal);
        const activities = await listActivities(campaign.id, signal);
        const created = await createAgent({
          full_name: PROBE_NAME,
          campaign_id: campaign.id,
          allowed_activity_ids: activities.slice(0, 2).map((it) => it.id),
          weekly_contracted_hours: 42,
          user_id: null,
        });
        // El alta no manda `status` y el brief dice que nace activo.
        if (created.status !== "active") throw new Error("El agente nuevo no nació activo");
        return `${created.id} · ${created.status}`;
      },
    },
    {
      label: "PUT /agentes/{id} (inactivar)",
      run: async (signal) => {
        const agents = await listAgents({ campaign_id: null, status: null }, signal);
        const probe = agents.find((it) => it.full_name === PROBE_NAME);
        if (probe === undefined) throw new Error("No quedó el agente del alta anterior");
        const updated = await updateAgent(probe.id, { status: "inactive" });
        return `${updated.status} · updated_at ${updated.updated_at}`;
      },
    },
    {
      label: "POST /agentes/carga-masiva",
      run: async (signal) => {
        const campaign = await firstCampaign(signal);
        const activities = await listActivities(campaign.id, signal);
        const allowed = activities.slice(0, 1).map((it) => it.id);
        const base = { allowed_activity_ids: allowed, weekly_contracted_hours: 36, user_id: null };

        const result = await bulkCreateAgents([
          { row_number: 1, full_name: "Carga masiva 1", campaign_id: campaign.id, ...base },
          { row_number: 2, full_name: "Carga masiva 2", campaign_id: campaign.id, ...base },
          { row_number: 3, full_name: "Carga masiva 3", campaign_id: campaign.id, ...base },
          // Esta tiene que caer: el lote no es todo o nada, así que las tres de arriba entran igual.
          { row_number: 4, full_name: "Carga masiva 4", campaign_id: "c_no_existe", ...base },
        ]);

        if (result.created.length !== 3 || result.skipped.length !== 1) {
          throw new Error(
            `Se esperaban 3 creados y 1 saltado; llegaron ${result.created.length} y ${result.skipped.length}`,
          );
        }
        const skipped = result.skipped[0];
        return `3 creados · fila ${skipped.row_number} saltada: ${skipped.reason}`;
      },
    },
  ],
  actividades: [
    { label: "GET /campanas", run: async (signal) => records(await listCampaigns(signal)) },
    {
      label: "POST /campanas",
      run: async () => {
        const created = await createCampaign({
          name: PROBE_NAME,
          operating_start: "08:00",
          operating_end: "17:00",
          slot_minutes: 30,
        });
        // El alta no manda `is_enabled` y el contrato dice que nace habilitada: si llegara en
        // `false`, la fixture y el contrato no coinciden.
        if (!created.is_enabled) throw new Error("La campaña nueva no nació habilitada");
        return `${created.id} · ${created.name}`;
      },
    },
    {
      label: "PUT /campanas/{id}",
      run: async (signal) => {
        const campaigns = await listCampaigns(signal);
        const probe = campaigns.find((it) => it.name === PROBE_NAME);
        if (probe === undefined) throw new Error("No quedó la campaña del alta anterior");
        const updated = await updateCampaign(probe.id, { slot_minutes: 60 });
        if (updated.updated_at === null) throw new Error("La edición no actualizó `updated_at`");
        return `slot_minutes ${updated.slot_minutes} · updated_at ${updated.updated_at}`;
      },
    },
    {
      label: "POST /campanas (nombre repetido)",
      run: () =>
        expectFailure(409, () =>
          createCampaign({
            // En minúsculas a propósito: la collation del backend es insensible a mayúsculas, así
            // que esto tiene que chocar igual.
            name: PROBE_NAME.toLocaleLowerCase("es"),
            operating_start: "08:00",
            operating_end: "17:00",
            slot_minutes: 30,
          }),
        ),
    },
    {
      label: "PUT /campanas/{id} (id inexistente)",
      run: () => expectFailure(404, () => updateCampaign("c_no_existe", { slot_minutes: 30 })),
    },
    {
      // T-028: el rango se valida sobre el resultado, así que alcanza con mandar **una** de las dos
      // horas para que quede al revés. Es la única validación de campo que esta ruta devuelve.
      label: "PUT /campanas/{id} (apertura después del cierre)",
      run: async (signal) => {
        const campaigns = await listCampaigns(signal);
        const probe = campaigns.find((it) => it.name === PROBE_NAME);
        if (probe === undefined) throw new Error("No quedó la campaña del alta anterior");
        return expectFailure(
          422,
          () => updateCampaign(probe.id, { operating_start: probe.operating_end }),
          // Con el texto y no solo con el status: un payload fuera de contrato también llega como
          // 422 y el chequeo pasaría por el motivo equivocado.
          "La hora de apertura debe ser anterior a la de cierre",
        );
      },
    },
    {
      label: "POST /campanas/{id}/actividades",
      run: async (signal) => {
        const campaign = await firstCampaign(signal);
        const created = await createActivity({
          campaign_id: campaign.id,
          name: PROBE_NAME,
          color: "#2563eb",
          counts_for_coverage: true,
        });
        return `${created.id} · ${created.name}`;
      },
    },
    {
      label: "PUT /campanas/{id}/actividades/{id}",
      run: async (signal) => {
        const campaign = await firstCampaign(signal);
        const activities = await listActivities(campaign.id, signal);
        const probe = activities.find((it) => it.name === PROBE_NAME);
        if (probe === undefined) throw new Error("No quedó la actividad del alta anterior");
        const updated = await updateActivity(campaign.id, probe.id, { counts_for_coverage: false });
        return `counts_for_coverage ${updated.counts_for_coverage}`;
      },
    },
    {
      label: "GET /campanas/{id}/actividades",
      run: async (signal) => records(await listActivities((await firstCampaign(signal)).id, signal)),
    },
    {
      label: "GET /plantilla-actividades",
      run: async (signal) => {
        const template = await getActivityTemplate(signal);
        if (template.length === 0) throw new Error("La plantilla inicial llegó vacía");
        // Numerada de corrido desde 0: es lo que la vista previa usa para mostrar el orden en que se
        // van a crear, así que un hueco acá se vería como un orden que no es.
        const expected = template.map((_, index) => index).join(",");
        const actual = template.map((row) => row.sort_order).join(",");
        if (actual !== expected) {
          throw new Error(`La plantilla no viene numerada de corrido: ${actual}`);
        }
        return `${template.length} filas · ${template.map((row) => row.name).join(", ")}`;
      },
    },
    {
      label: "POST /campanas/{id}/actividades/carga-masiva",
      run: async (signal) => {
        const campaign = await firstCampaign(signal);

        const result = await bulkCreateActivities(campaign.id, [
          { row_number: 1, name: "Carga masiva actividad", color: "#0ea5e9", counts_for_coverage: true },
          // Esta tiene que caer por nombre repetido: la dejó el alta individual de más arriba. El
          // lote no es todo o nada, así que la de arriba entra igual.
          { row_number: 2, name: PROBE_NAME, color: "#ef4444", counts_for_coverage: true },
        ]);

        if (result.created.length !== 1 || result.skipped.length !== 1) {
          throw new Error(
            `Se esperaban 1 creada y 1 saltada; llegaron ${result.created.length} y ${result.skipped.length}`,
          );
        }
        const skipped = result.skipped[0];
        // El `sort_order` lo pone el servicio, a continuación del catálogo: la fila no lo manda.
        return `${result.created[0].name} en ${result.created[0].sort_order} · fila ${skipped.row_number} saltada: ${skipped.reason}`;
      },
    },
    {
      label: "GET /estados-programacion",
      run: async (signal) => records(await listAbsenceStatuses(signal)),
    },
    {
      label: "POST /estados-programacion",
      run: async () => {
        const created = await createAbsenceStatus({ name: PROBE_NAME, blocks_shifts: true });
        // El alta no manda `counts_for_coverage` y el esquema lo declara literal `false`: si el
        // mock lo pusiera en `true`, la respuesta no validaría y esto no llegaría acá.
        return `${created.id} · bloquea turnos: ${created.blocks_shifts}`;
      },
    },
    {
      label: "PUT /estados-programacion/{id}",
      run: async (signal) => {
        const statuses = await listAbsenceStatuses(signal);
        const probe = statuses.find((it) => it.name === PROBE_NAME);
        if (probe === undefined) throw new Error("No quedó el estado del alta anterior");
        const updated = await updateAbsenceStatus(probe.id, { blocks_shifts: false });
        return `bloquea turnos: ${updated.blocks_shifts}`;
      },
    },
  ],
  turnos: [
    { label: "GET /turnos", run: async (signal) => records(await listShiftTemplates(signal)) },
    {
      label: "POST /turnos",
      run: async () => {
        const created = await createShiftTemplate({
          name: PROBE_NAME,
          start: "10:00",
          end: "18:00",
          weekdays: ["monday", "wednesday", "friday"],
        });
        if (!created.is_enabled) throw new Error("La plantilla nueva no nació habilitada");
        return `${created.id} · ${created.start}-${created.end} · ${created.weekdays.length} días`;
      },
    },
    {
      label: "PUT /turnos/{id}",
      run: async (signal) => {
        const probe = await probeShiftTemplate(signal);
        const updated = await updateShiftTemplate(probe.id, {
          name: PROBE_NAME,
          start: "11:00",
          end: "19:00",
          weekdays: ["tuesday", "thursday"],
        });
        return `${updated.start}-${updated.end} · ${updated.weekdays.join(", ")}`;
      },
    },
    {
      label: "PATCH /turnos/{id}/disable",
      run: async (signal) => {
        const probe = await probeShiftTemplate(signal);
        const disabled = await disableShiftTemplate(probe.id);
        if (disabled.is_enabled) throw new Error("La plantilla quedó habilitada igual");

        // Deshabilitar es un dato, no un borrado: la lectura siguiente la trae igual, con
        // `is_enabled` en false. Si desapareciera del catálogo, la pantalla no podría rehabilitarla.
        const stored = (await listShiftTemplates(signal)).find((it) => it.id === probe.id);
        if (stored === undefined) throw new Error("La plantilla desapareció del catálogo");
        if (stored.is_enabled) throw new Error("La lectura siguiente la trajo habilitada");

        return `${stored.id} · habilitada: ${stored.is_enabled}`;
      },
    },
    {
      label: "PATCH /turnos/{id}/enable (repetir no cambia nada)",
      run: async (signal) => {
        const probe = await probeShiftTemplate(signal);
        const enabled = await enableShiftTemplate(probe.id);
        if (!enabled.is_enabled) throw new Error("La plantilla no volvió a quedar habilitada");

        // Pedir el estado en el que ya está no es error y no mueve `updated_at`: el backend
        // devuelve la entrada tal cual y no escribe historial.
        const again = await enableShiftTemplate(probe.id);
        if (again.updated_at !== enabled.updated_at) {
          throw new Error("Repetir la habilitación movió updated_at");
        }

        return `habilitada: ${again.is_enabled} · repetir no movió updated_at`;
      },
    },
    {
      label: "POST /asignaciones-turno (el descanso le gana)",
      run: async (signal) => {
        const campaign = await firstCampaign(signal);
        const monday = currentMonday();
        const days = await listRests(campaign.id, monday, signal);
        const resting = days[0].agent_ids[0];
        if (resting === undefined) throw new Error("Nadie descansa el lunes: no hay nada que saltar");

        const result = await assignShift({
          agent_ids: [resting],
          start: "08:00",
          end: "16:00",
          // Jornada a mano: no sale de la biblioteca (T-033).
          template_id: null,
          weekdays: ["monday"],
          start_date: monday,
          end_date: monday,
        });

        // El único día pedido es el que el agente descansa, así que no le queda nada asignado y el
        // salto tiene que venir con esa fecha, no con `null`.
        const skipped = result.skipped.find((it) => it.agent_id === resting);
        if (skipped === undefined) throw new Error("No reportó el día de descanso como saltado");
        if (skipped.skipped_date !== monday) {
          throw new Error(`Saltó con la fecha ${skipped.skipped_date} en vez de ${monday}`);
        }
        return `${result.assigned_agent_ids.length} asignados · saltó ${skipped.skipped_date}: ${skipped.reason}`;
      },
    },
    {
      label: "POST /asignaciones-turno/quitar (el descanso queda, repetirlo no hace nada)",
      run: async (signal) => {
        const campaign = await firstCampaign(signal);
        const monday = currentMonday();
        const days = await listRests(campaign.id, monday, signal);
        const resting = days[0].agent_ids[0];
        const agent = (await listAgents({ campaign_id: campaign.id, status: "active" }, signal)).find(
          (it) => !days[0].agent_ids.includes(it.id),
        );
        if (resting === undefined || agent === undefined) throw new Error("Falta con quién probar");

        await assignShift({
          agent_ids: [agent.id],
          start: "08:00",
          end: "16:00",
          template_id: null,
          weekdays: ["monday"],
          start_date: monday,
          end_date: monday,
        });
        const input = { agent_ids: [agent.id, resting], dates: [monday] };
        const first = await removeShifts(input);
        const second = await removeShifts(input);
        if (first.removed_days !== 1 || second.removed_days !== 0) {
          throw new Error(`Quitó ${first.removed_days} y después ${second.removed_days}`);
        }
        return `1 turno quitado · ${first.skipped.length} días de descanso sin tocar`;
      },
    },
    {
      label: "POST /asignaciones-turno (agente inactivo)",
      run: async (signal) => {
        const inactive = await listAgents({ campaign_id: null, status: "inactive" }, signal);
        const target = inactive[0];
        if (target === undefined) throw new Error("No hay agentes inactivos sembrados");
        const monday = currentMonday();

        const result = await assignShift({
          agent_ids: [target.id],
          start: "08:00",
          end: "16:00",
          // Jornada a mano: no sale de la biblioteca (T-033).
          template_id: null,
          weekdays: ["monday"],
          start_date: monday,
          end_date: monday,
        });

        const skipped = result.skipped.find((it) => it.agent_id === target.id);
        // Al agente entero, no a un día suyo: por eso `skipped_date` va en `null`.
        if (skipped === undefined || skipped.skipped_date !== null) {
          throw new Error("No saltó al agente entero con `skipped_date` en null");
        }
        return `${skipped.reason} · skipped_date null`;
      },
    },
    {
      label: "POST /asignaciones-turno (rango invertido)",
      run: async () => {
        const monday = currentMonday();
        return expectFailure(422, () =>
          assignShift({
            agent_ids: ["ag_001"],
            start: "08:00",
            end: "16:00",
            // Jornada a mano: no sale de la biblioteca (T-033).
            template_id: null,
            weekdays: ["monday"],
            start_date: monday,
            // Fecha fija y muy anterior: lo que se prueba es el rango invertido, no el calendario.
            end_date: "2020-01-06",
          }),
        );
      },
    },
  ],
  descansos: [
    {
      label: "GET /descansos",
      run: async (signal) => {
        const campaign = await firstCampaign(signal);
        const days = await listRests(campaign.id, currentMonday(), signal);
        // El contrato devuelve los siete días, también los vacíos: menos de siete es un error.
        if (days.length !== 7) throw new Error(`Llegaron ${days.length} días y tienen que ser 7`);
        const total = days.reduce((sum, day) => sum + day.agent_ids.length, 0);
        return `7 días · ${total} descansos`;
      },
    },
    {
      label: "GET /descansos (semana que no empieza en lunes)",
      run: async (signal) => {
        const campaign = await firstCampaign(signal);
        return expectFailure(422, () => listRests(campaign.id, martesDeEstaSemana(), signal));
      },
    },
    {
      label: "POST /descansos",
      run: async (signal) => {
        const campaign = await firstCampaign(signal);
        const agents = await listAgents({ campaign_id: campaign.id, status: "active" }, signal);
        const target = agents[0];
        if (target === undefined) throw new Error("No hay agentes activos a los que asignar");

        const assigned = await assignRests({
          agent_ids: [target.id],
          date: currentMonday(),
          status_id: WEEKLY_REST_STATUS,
        });

        // Reasignar el mismo agente-día reemplaza, no duplica: la clave es agente + fecha.
        await assignRests({
          agent_ids: [target.id],
          date: currentMonday(),
          status_id: WEEKLY_REST_STATUS,
        });
        const days = await listRests(campaign.id, currentMonday(), signal);
        const monday = days[0];
        const repeated = monday.agent_ids.filter((id) => id === target.id).length;
        if (repeated !== 1) throw new Error(`El agente quedó ${repeated} veces en el mismo día`);

        return `${assigned.length} asignado · sin duplicar al reasignar`;
      },
    },
    {
      label: "PUT /descansos",
      run: async (signal) => {
        const campaign = await firstCampaign(signal);
        const days = await listRests(campaign.id, currentMonday(), signal);
        const agentId = days[0].agent_ids[0];
        if (agentId === undefined) throw new Error("No hay descansos que modificar el lunes");
        const updated = await updateRest({
          agent_id: agentId,
          date: currentMonday(),
          status_id: "st_vacaciones",
        });
        return `${updated.agent_id} · ${updated.status_id}`;
      },
    },
    {
      label: "PUT /descansos (estado deshabilitado)",
      run: async (signal) => {
        const campaign = await firstCampaign(signal);
        const days = await listRests(campaign.id, currentMonday(), signal);
        const agentId = days[0].agent_ids[0];
        if (agentId === undefined) throw new Error("No hay descansos que modificar el lunes");
        // `st_otro` está deshabilitado en la fixture: el backend no deja registrar con un estado
        // retirado del catálogo.
        return expectFailure(422, () =>
          updateRest({ agent_id: agentId, date: currentMonday(), status_id: "st_otro" }),
        );
      },
    },
    {
      label: "POST /descansos/mover (jornada y cobertura lo ven)",
      run: async (signal) => {
        const campaign = await firstCampaign(signal);
        const before = await getWeekProgram(
          {
            campaign_id: campaign.id,
            week_start: currentMonday(),
            date: null,
            agent_id: null,
            activity_id: null,
          },
          signal,
        );
        // Alguien que descanse un día y tenga otro programado: es al que mover el descanso le cambia
        // la jornada y la cobertura.
        const found = before.agents
          .map((agent) => ({
            agentId: agent.agent_id,
            from: agent.days.find((day) => day.is_rest),
            to: agent.days.find(
              (day) => day.shift !== null && day.segments.some((it) => it.content.kind === "activity"),
            ),
          }))
          .find((it) => it.from !== undefined && it.to !== undefined);
        if (found?.from === undefined || found.to === undefined) {
          throw new Error("No hay nadie con un descanso y un día programado");
        }

        const { agentId, from, to } = found;
        const total = async (): Promise<number> => {
          const table = await getCoverage({ campaign_id: campaign.id, date: to.date }, signal);
          return Object.values(table.totals).reduce((sum, count) => sum + count, 0);
        };
        const totalBefore = await total();
        await moveRest({ agent_id: agentId, date: from.date, new_date: to.date });

        const after = await getWeekProgram(
          {
            campaign_id: campaign.id,
            week_start: currentMonday(),
            date: null,
            agent_id: agentId,
            activity_id: null,
          },
          signal,
        );
        const moved = after.agents[0].days.find((day) => day.date === to.date);
        if (moved?.is_rest !== true || moved.shift !== null) {
          throw new Error("El día nuevo siguió con jornada");
        }
        const totalAfter = await total();
        if (totalAfter >= totalBefore) throw new Error("La cobertura siguió contando a quien descansa");
        return `${from.date} → ${to.date} · cobertura ${totalBefore} → ${totalAfter}`;
      },
    },
    {
      label: "POST /descansos/mover (el día nuevo ya tiene descanso)",
      run: async (signal) => {
        const campaign = await firstCampaign(signal);
        const agentId = (await listRests(campaign.id, currentMonday(), signal))[0].agent_ids[0];
        if (agentId === undefined) throw new Error("No hay descansos que mover el lunes");
        await assignRests({
          agent_ids: [agentId],
          date: martesDeEstaSemana(),
          status_id: WEEKLY_REST_STATUS,
        });
        return expectFailure(409, () =>
          moveRest({ agent_id: agentId, date: currentMonday(), new_date: martesDeEstaSemana() }),
        );
      },
    },
    {
      label: "DELETE /descansos (y la semana lo ve)",
      run: async (signal) => {
        const campaign = await firstCampaign(signal);
        const agentId = (await listRests(campaign.id, currentMonday(), signal))[0].agent_ids[0];
        if (agentId === undefined) throw new Error("No hay descansos que quitar el lunes");

        await deleteRest(agentId, currentMonday());

        // Que la llamada no falle no prueba que haya quitado nada: se relee la semana y el agente
        // ya no puede estar en el lunes.
        const days = await listRests(campaign.id, currentMonday(), signal);
        if (days[0].agent_ids.includes(agentId)) throw new Error("El descanso siguió asignado");

        return `${agentId} quitado · ${days[0].agent_ids.length} descansan el lunes`;
      },
    },
    {
      label: "DELETE /descansos (agente-día sin descanso)",
      run: async (signal) => {
        const campaign = await firstCampaign(signal);
        const agentId = (await listRests(campaign.id, currentMonday(), signal))[0].agent_ids[0];
        if (agentId === undefined) throw new Error("No hay descansos que quitar el lunes");

        // Se quita y se vuelve a quitar: la segunda vez el agente-día ya no tiene descanso, y eso
        // es un 404, no un 204 silencioso.
        await deleteRest(agentId, currentMonday());
        return expectFailure(404, () => deleteRest(agentId, currentMonday()));
      },
    },
  ],
  programacion: [
    {
      label: "GET /programacion",
      run: async (signal) => {
        const campaign = await firstCampaign(signal);
        const week = await getWeekProgram(noFilters(campaign.id, currentMonday()), signal);
        const cells = week.agents.reduce(
          (sum, row) => sum + row.days.reduce((inner, day) => inner + day.segments.length, 0),
          0,
        );
        return `${week.agents.length} agentes · ${week.agents[0]?.days.length ?? 0} días · ${cells} tramos · ${week.state}`;
      },
    },
    {
      label: "GET /programacion (invariantes del generador)",
      run: async (signal) => {
        const campaign = await firstCampaign(signal);
        const week = await getWeekProgram(noFilters(campaign.id, currentMonday()), signal);
        const agents = await listAgents({ campaign_id: campaign.id, status: null }, signal);
        const broken = weekInvariant(week, agents);
        if (broken !== null) throw new Error(broken);

        const withShift = week.agents.reduce(
          (sum, row) => sum + row.days.filter((day) => day.shift !== null).length,
          0,
        );
        // Si ninguna jornada llegara, el campo `shift` estaría muerto y la grilla no podría
        // calcular la franja fuera del turno.
        if (withShift === 0) throw new Error("Ningún día trajo jornada (`shift` siempre null)");
        return `alineados, dentro de la jornada y permitidos · ${withShift} días con jornada`;
      },
    },
    {
      label: "GET /programacion?date=",
      run: async (signal) => {
        const campaign = await firstCampaign(signal);
        const week = await getWeekProgram(
          { ...noFilters(campaign.id, currentMonday()), date: currentMonday() },
          signal,
        );
        const days = week.agents[0]?.days.length ?? 0;
        if (days !== 1) throw new Error(`El filtro por día devolvió ${days} días y no 1`);
        return `1 día · ${week.agents.length} agentes`;
      },
    },
    {
      label: "GET /programacion?activity_id=",
      run: async (signal) => {
        const campaign = await firstCampaign(signal);
        const monday = currentMonday();
        const all = await getWeekProgram(noFilters(campaign.id, monday), signal);

        // Se elige una actividad que esté programada de verdad: filtrar por una que nadie tiene
        // devolvería cero filas y eso no distingue "filtra bien" de "filtra todo".
        const programmed = all.agents
          .flatMap((row) => row.days)
          .flatMap((day) => day.segments)
          .find((segment) => segment.content.kind === "activity");
        if (programmed === undefined || programmed.content.kind !== "activity") {
          throw new Error("La semana no tiene ninguna actividad programada");
        }
        const activityId = programmed.content.activity_id;

        const filtered = await getWeekProgram(
          { ...noFilters(campaign.id, monday), activity_id: activityId },
          signal,
        );
        if (filtered.agents.length === 0) throw new Error("El filtro por actividad dejó cero filas");
        if (filtered.agents.length > all.agents.length) {
          throw new Error("El filtro por actividad agregó filas");
        }
        return `${filtered.agents.length} de ${all.agents.length} filas con ${activityId}`;
      },
    },
    {
      label: "GET /programacion (semana sin sembrar)",
      run: async (signal) => {
        const campaign = await firstCampaign(signal);
        // Un lunes muy adelante: navegar fuera de las tres semanas sembradas no inventa nada.
        const week = await getWeekProgram(noFilters(campaign.id, "2027-06-07"), signal);
        const cells = week.agents.reduce(
          (sum, row) => sum + row.days.reduce((inner, day) => inner + day.segments.length, 0),
          0,
        );
        if (cells !== 0) throw new Error(`Una semana sin sembrar trajo ${cells} tramos`);
        return `${week.agents.length} agentes · 0 tramos · ${week.state}`;
      },
    },
    {
      label: "PUT /programacion/guardar",
      run: async (signal) => {
        const { campaign, agentId, day } = await programmedDay(signal);
        const saved = await saveDayProgram({
          agent_id: agentId,
          date: day.date,
          segments: day.segments.slice(0, 1),
          expected_updated_at: day.updated_at,
        });

        if (saved.updated_at === day.updated_at) {
          throw new Error("El guardado no cambió `updated_at`");
        }

        // Se relee: que la respuesta traiga el dato no prueba que haya quedado guardado.
        const week = await getWeekProgram(
          { ...noFilters(campaign.id, currentMonday()), agent_id: agentId, date: day.date },
          signal,
        );
        const reread = week.agents[0]?.days[0];
        if (reread?.segments.length !== 1) {
          throw new Error(`Al releer quedaron ${reread?.segments.length} tramos y no 1`);
        }
        return `1 tramo guardado · updated_at ${saved.updated_at}`;
      },
    },
    {
      label: "PUT /programacion/guardar (expected_updated_at viejo)",
      run: async (signal) => {
        const { agentId, day } = await programmedDay(signal);
        // Primer guardado: deja una versión nueva.
        await saveDayProgram({
          agent_id: agentId,
          date: day.date,
          segments: day.segments.slice(0, 1),
          expected_updated_at: day.updated_at,
        });
        // Segundo con la versión vieja: es exactamente lo que pasa cuando otra persona guardó en el
        // medio. El copy que llega tiene que ser el de concurrencia, no el genérico del chasis.
        return expectFailure(
          409,
          () =>
            saveDayProgram({
              agent_id: agentId,
              date: day.date,
              segments: day.segments.slice(0, 2),
              expected_updated_at: day.updated_at,
            }),
          "modificado por otra persona",
        );
      },
    },
    {
      label: "PUT /programacion/guardar (tramo desalineado)",
      run: async (signal) => {
        const { agentId, day } = await programmedDay(signal);
        const first = day.segments[0];
        return expectFailure(
          422,
          () =>
            saveDayProgram({
              agent_id: agentId,
              date: day.date,
              // Diez minutos corrido: es una hora válida, así que pasa la validación de forma y
              // tiene que caer por la regla de la franja.
              segments: [{ ...first, start: "07:10", end: "07:40" }],
              expected_updated_at: day.updated_at,
            }),
          "desalineado",
        );
      },
    },
    {
      label: "PUT /programacion/guardar (actividad ajena al agente)",
      run: async (signal) => {
        const { campaign, agentId, day } = await programmedDay(signal);
        const agents = await listAgents({ campaign_id: campaign.id, status: "active" }, signal);
        const agent = agents.find((it) => it.id === agentId);
        const activities = await listActivities(campaign.id, signal);
        const forbidden = activities.find(
          (it) => agent !== undefined && !agent.allowed_activity_ids.includes(it.id),
        );
        if (forbidden === undefined) {
          throw new Error("El agente tiene habilitadas todas las actividades de la campaña");
        }

        const first = day.segments[0];
        return expectFailure(
          422,
          () =>
            saveDayProgram({
              agent_id: agentId,
              date: day.date,
              segments: [
                { ...first, content: { kind: "activity", activity_id: forbidden.id } },
              ],
              expected_updated_at: day.updated_at,
            }),
          "no está habilitada para",
        );
      },
    },
    {
      label: "GET /programacion (sin week_start)",
      run: async (signal) => {
        const campaign = await firstCampaign(signal);
        // El backend los exige aunque `programFiltersSchema` los declare `nullable`.
        return expectFailure(422, () =>
          getWeekProgram(
            {
              campaign_id: campaign.id,
              week_start: null,
              date: null,
              agent_id: null,
              activity_id: null,
            },
            signal,
          ),
        );
      },
    },
  ],
  cobertura: [
    {
      label: "Motor: asignar se recorta a la jornada y une los tramos iguales",
      run: async () => {
        const chat: ProgramCellContent = { kind: "activity", activity_id: "chat" };
        const other: ProgramCellContent = { kind: "activity", activity_id: "otra" };
        const day: DayProgram = {
          agent_id: "a",
          date: currentMonday(),
          // La jornada arranca a mitad de una franja: esa no se puede asignar.
          shift: { start: "08:15", end: "12:00" },
          is_rest: false,
          rest_status_id: null,
          segments: [{ start: "09:00", end: "12:00", content: other }],
          updated_at: null,
        };
        const show = (segments: ProgramSegment[] | null) =>
          segments === null
            ? "sin cambios"
            : segments
                .map(
                  ({ start, end, content }) =>
                    `${start}-${end} ${content.kind === "activity" ? content.activity_id : ""}`,
                )
                .join(", ");
        const expected: [string, string][] = [
          [
            show(paintRange(day, { start: "07:00", end: "10:00" }, 30, chat)),
            "08:30-10:00 chat, 10:00-12:00 otra",
          ],
          [
            show(paintRange(day, { start: "10:00", end: "11:00" }, 30, null)),
            "09:00-10:00 otra, 11:00-12:00 otra",
          ],
          [show(paintRange(day, { start: "08:30", end: "09:00" }, 30, other)), "08:30-12:00 otra"],
          [show(paintRange(day, { start: "13:00", end: "14:00" }, 30, chat)), "sin cambios"],
          [show(paintRange({ ...day, is_rest: true }, { start: "09:00", end: "10:00" }, 30, null)), "sin cambios"],
        ];
        const wrong = expected.find(([got, want]) => got !== want);
        if (wrong !== undefined) throw new Error(`Dio "${wrong[0]}" y tenía que dar "${wrong[1]}"`);
        return `${expected.length} casos`;
      },
    },
    {
      label: "Motor: la semana cargada coincide con la respuesta y editar toca un solo agente (T-053)",
      run: async (signal) => {
        const campaign = await firstCampaign(signal);
        const week = await getWeekProgram(
          {
            campaign_id: campaign.id,
            week_start: currentMonday(),
            date: null,
            agent_id: null,
            activity_id: null,
          },
          signal,
        );
        const dates = datesInRange(week.week_start, week.week_end);
        const rows = programGridRows(week, dates);
        if (rows.length !== week.agents.length * 7) {
          throw new Error(`${rows.length} filas para ${week.agents.length} agentes`);
        }

        // Franja por franja contra los tramos que mandó el servidor.
        const range = { start: week.operating_start, end: week.operating_end };
        for (const { day, key, dayHours } of rows) {
          if (day.is_rest) continue;
          const cells = buildDayCells(day, range, week.slot_minutes);
          const painted = cells.filter(({ content }) => content?.kind === "activity").length;
          if (painted * week.slot_minutes !== dayHours * 60) {
            throw new Error(`${key} dice ${dayHours} h y tiene ${painted} franjas de actividad`);
          }
          for (const cell of cells) {
            const sent = day.segments.find(
              ({ start, end }) => start <= cell.slot_start && cell.slot_end <= end,
            );
            if (cell.content !== (sent?.content ?? null)) {
              throw new Error(`${key} ${cell.slot_start} no es lo que mandó el servidor`);
            }
          }
        }

        const { day: edited } = rows[0]!;
        const id = dayKey(edited.agent_id, edited.date);
        const draft = { days: { [id]: [] }, baseUpdatedAt: { [id]: edited.updated_at } };
        const after = programGridRows(applyDraft(week, draft), dates);
        const touched = after.filter((row, index) => row !== rows[index]);
        if (touched.length !== 7 || touched.some(({ day }) => day.agent_id !== edited.agent_id)) {
          throw new Error(`Editar un día cambió ${touched.length} filas y son las 7 de su agente`);
        }
        const again = programGridRows(applyDraft(week, { ...draft }), dates);
        if (again.some((row, index) => row !== after[index])) {
          throw new Error("Volver a mezclar el mismo borrador cambió filas");
        }
        return `${rows.length} filas · ${rows.filter(({ day }) => day.segments.length === 0).length} sin programación`;
      },
    },
    {
      label: "Motor: el día de descanso no suma y se pinta entero (T-048)",
      run: async (signal) => {
        const campaign = await firstCampaign(signal);
        const activities = await listActivities(campaign.id, signal);
        const week = await getWeekProgram(
          {
            campaign_id: campaign.id,
            week_start: currentMonday(),
            date: null,
            agent_id: null,
            activity_id: null,
          },
          signal,
        );
        const counting = new Set(activities.filter((it) => it.counts_for_coverage).map((it) => it.id));
        const worked = week.agents
          .flatMap((agent) => agent.days)
          .find((day) =>
            day.segments.some(
              ({ content }) => content.kind === "activity" && counting.has(content.activity_id),
            ),
          );
        if (worked === undefined) throw new Error("No hay ningún día programado que probar");

        // El mismo día, con sus tramos puestos, pero descansando: es como queda uno al que se le
        // asigna el descanso después de programarlo.
        const rested = { ...worked, shift: null, is_rest: true, rest_status_id: WEEKLY_REST_STATUS };
        const total = (day: DayProgram): number =>
          Object.values(
            buildCoverageTable(
              { ...week, agents: [{ agent_id: day.agent_id, full_name: "", days: [day] }] },
              day.date,
              activities,
            ).totals,
          ).reduce((sum, count) => sum + count, 0);
        if (total(worked) === 0) throw new Error("El día de prueba no sumaba en la cobertura");
        if (total(rested) !== 0) throw new Error("Quien descansa siguió sumando en la cobertura");
        if (dayScheduledHours(rested) !== 0) throw new Error("El día de descanso sumó horas");

        const cells = buildDayCells(
          rested,
          { start: week.operating_start, end: week.operating_end },
          week.slot_minutes,
        );
        const painted = cells.filter(
          ({ content }) => content?.kind === "absence" && content.status_id === WEEKLY_REST_STATUS,
        );
        if (cells.length === 0 || painted.length !== cells.length) {
          throw new Error(`${painted.length} de ${cells.length} franjas pintadas de descanso`);
        }
        return `${cells.length} franjas de descanso · 0 horas · 0 en cobertura`;
      },
    },
    {
      label: "GET /cobertura",
      run: async (signal) => {
        const campaign = await firstCampaign(signal);
        const table = await getCoverage({ campaign_id: campaign.id, date: currentMonday() }, signal);
        const pico = Math.max(...Object.values(table.totals));
        return `${table.hours.length} horas · ${table.rows.length} actividades · pico ${pico} agentes`;
      },
    },
    {
      label: "GET /cobertura (sin ausencias y sin duplicar)",
      run: async (signal) => {
        const campaign = await firstCampaign(signal);
        const activities = await listActivities(campaign.id, signal);
        const table = await getCoverage({ campaign_id: campaign.id, date: currentMonday() }, signal);

        // Regla del brief §9: ninguna actividad que no suma puede ser fila del resumen, y ningún
        // estado de ausencia tampoco.
        const noCuenta = activities.filter((it) => !it.counts_for_coverage).map((it) => it.id);
        const intrusa = table.rows.find((row) => noCuenta.includes(row.activity_id));
        if (intrusa !== undefined) {
          throw new Error(`${intrusa.activity_name} no suma en cobertura y está como fila`);
        }

        // El total cuenta AGENTES: quien cambió de actividad dentro de la hora suma una vez, así
        // que el total nunca puede pasar la suma de las filas, y normalmente es menor.
        for (const hour of table.hours) {
          const sumaFilas = table.rows.reduce((sum, row) => sum + (row.counts[hour] ?? 0), 0);
          const total = table.totals[hour] ?? 0;
          if (total > sumaFilas) {
            throw new Error(`A las ${hour} el total (${total}) pasa la suma de filas (${sumaFilas})`);
          }
        }

        const horasConSolape = table.hours.filter((hour) => {
          const sumaFilas = table.rows.reduce((sum, row) => sum + (row.counts[hour] ?? 0), 0);
          return sumaFilas > (table.totals[hour] ?? 0);
        }).length;
        return `${table.rows.length} filas, todas operativas · ${horasConSolape} horas con cambio de actividad`;
      },
    },
  ],
  publicacion: [
    {
      label: "GET /semanas (en curso)",
      run: async (signal) => {
        const campaign = await firstCampaign(signal);
        const week = await getWeekPublication(campaign.id, currentMonday(), signal);
        if (week.state !== "draft" || week.published_at !== null) {
          throw new Error(`La semana en curso llegó como ${week.state}`);
        }
        return `${week.week_start} · ${week.state} · published_at null`;
      },
    },
    {
      label: "GET /semanas (la anterior, publicada)",
      run: async (signal) => {
        const campaign = await firstCampaign(signal);
        const week = await getWeekPublication(campaign.id, previousMonday(), signal);
        if (week.state !== "published" || week.published_at === null) {
          throw new Error(`La semana anterior llegó como ${week.state}`);
        }
        return `${week.week_start} · ${week.state} · ${week.published_at}`;
      },
    },
    {
      label: "POST /semanas/publicar (y la grilla lo ve)",
      run: async (signal) => {
        const campaign = await firstCampaign(signal);
        const monday = currentMonday();
        const published = await publishWeek({ campaign_id: campaign.id, week_start: monday });
        if (published.state !== "published") throw new Error("Publicar no cambió el estado");

        // Lo que importa: `/semanas` y `/programacion` leen la misma fuente, así que la grilla
        // tiene que avisar que lo que se está editando ya está publicado.
        const week = await getWeekProgram(noFilters(campaign.id, monday), signal);
        if (week.state !== "published") {
          throw new Error(`La grilla sigue en "${week.state}" después de publicar`);
        }
        return `publicada ${published.published_at} · la grilla dice ${week.state}`;
      },
    },
    {
      label: "POST /semanas/publicar (ya publicada)",
      run: async (signal) => {
        const campaign = await firstCampaign(signal);
        return expectFailure(
          409,
          () => publishWeek({ campaign_id: campaign.id, week_start: previousMonday() }),
          "ya está publicada",
        );
      },
    },
  ],
  historial: [
    {
      label: "GET /historial",
      run: async (signal) => {
        const timeline = await listOpsHistory({}, signal);
        if (timeline.length === 0) throw new Error("El historial llegó vacío");
        // De lo más reciente a lo más viejo: es una línea de tiempo, no una lista cualquiera.
        const desordenado = timeline.some(
          (record, index) => index > 0 && record.occurred_at > timeline[index - 1].occurred_at,
        );
        if (desordenado) throw new Error("El historial no viene de lo más reciente a lo más viejo");
        return `${timeline.length} registros · el último ${timeline[0].action}`;
      },
    },
    {
      label: "GET /historial?entity_type=",
      run: async (signal) => {
        const all = await listOpsHistory({}, signal);
        const filtered = await listOpsHistory({ entity_type: "agent" }, signal);
        if (filtered.length === 0 || filtered.length >= all.length) {
          throw new Error(`El filtro devolvió ${filtered.length} de ${all.length}`);
        }
        const intruso = filtered.find((it) => it.entity_type !== "agent");
        if (intruso !== undefined) throw new Error(`Se filtró mal: entró ${intruso.entity_type}`);
        return `${filtered.length} de ${all.length} sobre agentes`;
      },
    },
    {
      label: "GET /historial?date_from=&date_to=",
      run: async (signal) => {
        const all = await listOpsHistory({}, signal);
        const desde = toISODate(addDays(new Date(), -3));
        const hasta = toISODate(new Date());
        const filtered = await listOpsHistory({ date_from: desde, date_to: hasta }, signal);
        if (filtered.length >= all.length) throw new Error("El filtro por fechas no recortó");
        const fuera = filtered.find(
          (it) => it.occurred_at.slice(0, 10) < desde || it.occurred_at.slice(0, 10) > hasta,
        );
        if (fuera !== undefined) throw new Error(`Entró ${fuera.occurred_at}, fuera del rango`);
        return `${filtered.length} de ${all.length} entre ${desde} y ${hasta}`;
      },
    },
    {
      label: "GET /historial (registra el guardado de la grilla)",
      run: async (signal) => {
        const antes = await listOpsHistory({ entity_type: "day_program" }, signal);
        const { agentId, day } = await programmedDay(signal);
        await saveDayProgram({
          agent_id: agentId,
          date: day.date,
          segments: day.segments.slice(0, 1),
          expected_updated_at: day.updated_at,
        });

        const despues = await listOpsHistory({ entity_type: "day_program" }, signal);
        if (despues.length !== antes.length + 1) {
          throw new Error(`El historial pasó de ${antes.length} a ${despues.length} registros`);
        }
        // `entity_id` compuesto: la entidad más fina es el agente-día, no la celda (C-04).
        const esperado = `${agentId}:${day.date}`;
        if (despues[0].entity_id !== esperado) {
          throw new Error(`Registró ${despues[0].entity_id} en vez de ${esperado}`);
        }
        return `${despues[0].action} sobre ${despues[0].entity_id}`;
      },
    },
    // Notificaciones no tiene sub-pestaña propia; cuelga de Historial porque son el mismo backlog
    // (BL-10) y las mismas decisiones abiertas (C-04, C-13).
    {
      label: "GET /notificaciones",
      run: async (signal) => {
        const inbox = await listOpsNotifications(signal);
        const sinLeer = inbox.filter((it) => it.read_at === null).length;
        return `${inbox.length} registros · ${sinLeer} sin leer`;
      },
    },
    {
      label: "PUT /notificaciones/{id}/leida",
      run: async (signal) => {
        const inbox = await listOpsNotifications(signal);
        const pendiente = inbox.find((it) => it.read_at === null);
        if (pendiente === undefined) throw new Error("No hay notificaciones sin leer");

        const leida = await markOpsNotificationRead(pendiente.id);
        if (leida.read_at === null) throw new Error("Marcarla leída no puso `read_at`");

        // Marcarla dos veces no mueve la fecha: la primera lectura es la que vale.
        const otraVez = await markOpsNotificationRead(pendiente.id);
        if (otraVez.read_at !== leida.read_at) {
          throw new Error("Marcarla leída de nuevo cambió la fecha");
        }
        return `read_at ${leida.read_at} · estable al repetir`;
      },
    },
  ],
};

function isAbort(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { name?: unknown }).name === "AbortError";
}

function describeFailure(err: unknown): string {
  if (err instanceof ApiError) return `${err.status} · ${err.message}`;
  if (err instanceof Error) return err.message;
  return "Error inesperado";
}

async function runCheck(check: OpsMockCheck, signal: AbortSignal): Promise<OpsMockCheckResult> {
  try {
    return { label: check.label, ok: true, detail: await check.run(signal) };
  } catch (err) {
    // La cancelación se propaga para que `useAsyncResource` la silencie: un ❌ por haber navegado
    // fuera de la pantalla sería un error inventado.
    if (isAbort(err)) throw err;
    return { label: check.label, ok: false, detail: describeFailure(err) };
  }
}

/**
 * Corre los chequeos de una sub-pestaña, **en serie**.
 *
 * En serie y no en paralelo porque el store del mock es mutable: una escritura corriendo a la par
 * de su lectura daría un resultado que depende de cuál llegó primero, y un chequeo que cambia de
 * resultado entre recargas no sirve para verificar nada.
 */
export async function runOpsMockSelfCheck(
  sectionKey: ProbeableSectionKey,
  signal: AbortSignal,
): Promise<OpsMockCheckResult[]> {
  // Vuelta a las fixtures antes de empezar: hay filas que escriben, y sin esto cada recarga del
  // panel arrastraría lo que dejó la anterior.
  resetOpsMockStore();

  const results: OpsMockCheckResult[] = [];
  for (const check of CHECKS_BY_SECTION[sectionKey]) {
    results.push(await runCheck(check, signal));
  }
  return results;
}
