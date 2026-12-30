// Mock de `/turnos` y `/asignaciones-turno`. Contrato: `backlog/ANEXO-A-T005-CONTRATO-API.md` §4.
//
// `/turnos` no es `/shift-templates` del portal de Junta: ese guarda `blocks: TimeRange[]` y este
// `start` / `end` / `weekdays`. Son dos recursos con nombres parecidos (T-001 §2.2).

import { datesInRange } from "@/lib/utils/week";

import {
  shiftAssignmentInputSchema,
  shiftRemovalInputSchema,
  shiftTemplateCreateSchema,
  type ShiftAssignmentResult,
  type ShiftAssignmentSkipped,
  type ShiftRemovalResult,
  type ShiftTemplate,
} from "../../types/shift";
import { mockError, parseMockBody, route, type OpsMockRoute } from "../http";
import type { MockShiftAssignment } from "../assignments";
import { weekdayOfDate, type StoredShiftTemplate } from "../seed/shifts";
import {
  assertUniqueName,
  auditOnCreate,
  auditOnUpdate,
  findOr404,
  nextId,
  replace,
  store,
} from "../store";

const DUPLICATE_NAME = "Ya existe una plantilla de turno con ese nombre";
const NOT_FOUND = "La plantilla de turno no existe";

/**
 * La plantilla con su conteo de uso, igual que lo arma el backend (`_with_agents_using`).
 *
 * Cuenta **agentes distintos** —el mismo agente asignado veinte días es un agente— y solo **de hoy
 * en adelante**: lo que sirve para decidir si retirar un turno es quién lo tiene programado, no
 * quién lo tuvo. Una asignación guardada sin `template_id` no cuenta para nadie, que es lo que pasa
 * con todo lo anterior a T-032.
 *
 * No se guarda en el store: es derivado, y guardarlo al lado de las asignaciones serían dos fuentes
 * de verdad que se pueden contradecir.
 */
function withAgentsUsing(template: StoredShiftTemplate): ShiftTemplate {
  // En UTC, que es con lo que cuenta el backend (`_utcnow().date()`). Con la fecha local, entre las
  // 19:00 y la medianoche en Colombia el mock contaría un día distinto del servidor.
  const today = new Date().toISOString().slice(0, 10);
  const agentIds = new Set(
    store()
      .shiftAssignments.filter((it) => it.template_id === template.id && it.date >= today)
      .map((it) => it.agent_id),
  );

  return { ...template, agents_using: agentIds.size };
}

function create(body: unknown): ShiftTemplate {
  const input = parseMockBody(shiftTemplateCreateSchema, body);
  const { shiftTemplates } = store();
  assertUniqueName(shiftTemplates, input.name, DUPLICATE_NAME);

  const created: StoredShiftTemplate = {
    id: nextId("sh"),
    ...input,
    // Omitir los descansos crea la plantilla sin ninguno: es el `default_factory=list` de
    // `ShiftTemplateCreate`. El `[]` se guarda explícito porque la lectura promete la clave siempre.
    breaks: input.breaks ?? [],
    is_enabled: true,
    ...auditOnCreate(),
  };
  shiftTemplates.push(created);
  // Nace sin asignaciones, así que el conteo va a dar cero. Se arma igual con el mismo recurso que
  // el resto: el alta responde la entidad completa, y el cero lo tiene que calcular, no suponer.
  return withAgentsUsing(created);
}

function update(templateId: string, body: unknown): ShiftTemplate {
  // La edición manda los mismos campos que el alta: `ShiftTemplateUpdate` es un alias de
  // `ShiftTemplateCreate`, no hay esquema parcial.
  const input = parseMockBody(shiftTemplateCreateSchema, body);
  const { shiftTemplates } = store();
  const current = findOr404(shiftTemplates, templateId, NOT_FOUND);
  assertUniqueName(shiftTemplates, input.name, DUPLICATE_NAME, templateId);

  // Editar la plantilla NO reescribe lo ya asignado: el brief §6 pide que un turno se pueda
  // modificar sin reconstruir la programación, y por eso la asignación guarda su propio
  // `start`/`end` en vez de apuntar acá.
  return withAgentsUsing(
    replace(shiftTemplates, {
      ...current,
      ...input,
      // El `PUT` es parcial en los descansos y solo en ellos: el servicio filtra con
      // `if value is not None`, así que omitirlos conserva los que ya tenía y `[]` los borra. Sin
      // esta línea, el spread de un `input` sin la clave los dejaría en `undefined`.
      breaks: input.breaks ?? current.breaks,
      ...auditOnUpdate(),
    }),
  );
}

/**
 * Saca la plantilla de circulación, o la vuelve a poner. La operación la dice la ruta: no hay
 * cuerpo (C-11).
 *
 * **Repetirla no es error y no mueve `updated_at`**, igual que el backend (`_set_enabled`): si ya
 * estaba en el estado pedido, devuelve la entrada tal cual. Tampoco deja historial, como el resto
 * de las escrituras de catálogo del mock.
 */
function setEnabled(templateId: string, isEnabled: boolean): ShiftTemplate {
  const { shiftTemplates } = store();
  const current = findOr404(shiftTemplates, templateId, NOT_FOUND);
  if (current.is_enabled === isEnabled) return withAgentsUsing(current);

  // Deshabilitar no borra ni toca lo asignado: los turnos ya asignados son agente-día con sus
  // propias horas (brief §6), así que la plantilla retirada solo deja de ofrecerse.
  return withAgentsUsing(
    replace(shiftTemplates, { ...current, is_enabled: isEnabled, ...auditOnUpdate() }),
  );
}

/**
 * Asigna una jornada a uno o varios agentes en un rango de fechas. Individual y masiva son la misma
 * llamada: individual es un lote de un agente.
 *
 * El lote **no es todo o nada**: devuelve a quiénes les quedó asignada y los saltados con su
 * motivo. `skipped_date` en `null` es "se saltó el agente entero"; con fecha, "se saltó ese día".
 */
function assign(body: unknown): ShiftAssignmentResult {
  const input = parseMockBody(shiftAssignmentInputSchema, body);
  if (input.end_date < input.start_date) {
    throw mockError(422, "La fecha final es anterior a la inicial");
  }

  // Una plantilla inexistente voltea el lote entero con 404, y **no** es un agente saltado: el
  // envío apuntaba a un turno que no existe, así que no hay nada que asignar a nadie. Es lo que
  // hace `_resolve_shift_template` en el backend, y se chequea antes que nada por lo mismo.
  if (input.template_id !== null) {
    findOr404(store().shiftTemplates, input.template_id, NOT_FOUND);
  }

  const { agents, campaigns, rests, shiftAssignments } = store();
  const assignedAgentIds: string[] = [];
  const skipped: ShiftAssignmentSkipped[] = [];
  const dates = datesInRange(input.start_date, input.end_date);

  for (const agentId of input.agent_ids) {
    const agent = agents.find((it) => it.id === agentId);
    if (agent === undefined) {
      skipped.push({ agent_id: agentId, skipped_date: null, reason: "El agente no existe" });
      continue;
    }
    if (agent.status === "inactive") {
      skipped.push({ agent_id: agentId, skipped_date: null, reason: "El agente está inactivo" });
      continue;
    }

    const campaign = campaigns.find((it) => it.id === agent.campaign_id);
    if (
      campaign === undefined ||
      input.start < campaign.operating_start ||
      input.end > campaign.operating_end
    ) {
      skipped.push({
        agent_id: agentId,
        skipped_date: null,
        reason: "El turno se sale del rango operativo de la campaña",
      });
      continue;
    }

    let assignedAny = false;
    for (const date of dates) {
      if (!input.weekdays.includes(weekdayOfDate(date))) continue;

      // El descanso le gana al turno: el día de descanso no recibe jornada y se reporta con su
      // fecha, para que la pantalla pueda decir exactamente qué día quedó afuera.
      if (rests.some((rest) => rest.agent_id === agentId && rest.date === date)) {
        skipped.push({ agent_id: agentId, skipped_date: date, reason: "El agente descansa ese día" });
        continue;
      }

      // Reasignar sobrescribe: la clave es agente + fecha.
      const assignment: MockShiftAssignment = {
        agent_id: agentId,
        date,
        start: input.start,
        end: input.end,
        template_id: input.template_id,
      };
      const existing = shiftAssignments.findIndex(
        (it) => it.agent_id === agentId && it.date === date,
      );
      if (existing === -1) shiftAssignments.push(assignment);
      else shiftAssignments[existing] = assignment;
      assignedAny = true;
    }

    if (assignedAny) assignedAgentIds.push(agentId);
    else if (!skipped.some((it) => it.agent_id === agentId)) {
      skipped.push({
        agent_id: agentId,
        skipped_date: null,
        reason: "Ningún día del rango cae en los días elegidos",
      });
    }
  }

  return { assigned_agent_ids: assignedAgentIds, skipped };
}

/** Quita turnos con las reglas del backend: ni los descansos ni lo programado se tocan. */
function remove(body: unknown): ShiftRemovalResult {
  const input = parseMockBody(shiftRemovalInputSchema, body);
  const { agents, dayPrograms, rests, shiftAssignments } = store();
  const result: ShiftRemovalResult = { removed_days: 0, programmed_days: 0, skipped: [] };

  for (const agentId of new Set(input.agent_ids)) {
    if (agents.find((it) => it.id === agentId)?.status !== "active") {
      result.skipped.push({
        agent_id: agentId,
        skipped_date: null,
        reason: "El agente no existe o está inactivo",
      });
      continue;
    }
    for (const date of new Set(input.dates)) {
      const isDay = (it: { agent_id: string; date: string }) =>
        it.agent_id === agentId && it.date === date;
      const index = shiftAssignments.findIndex(isDay);
      if (index === -1) continue;
      if (rests.some(isDay)) {
        result.skipped.push({
          agent_id: agentId,
          skipped_date: date,
          reason: "El agente descansa ese día",
        });
        continue;
      }
      shiftAssignments.splice(index, 1);
      result.removed_days += 1;
      if (
        dayPrograms
          .find(isDay)
          ?.segments.some(({ content }) => content.kind === "activity")
      ) {
        result.programmed_days += 1;
      }
    }
  }
  return result;
}

export const SHIFT_ROUTES: OpsMockRoute[] = [
  // El conteo se arma en la lectura, no se guarda: es la misma decisión del backend.
  route("GET", /^\/turnos$/, () => store().shiftTemplates.map(withAgentsUsing)),
  route("POST", /^\/turnos$/, (request) => create(request.body)),
  route("PUT", /^\/turnos\/([^/]+)$/, (request) => update(request.params[0], request.body)),
  route("PATCH", /^\/turnos\/([^/]+)\/disable$/, (request) => setEnabled(request.params[0], false)),
  route("PATCH", /^\/turnos\/([^/]+)\/enable$/, (request) => setEnabled(request.params[0], true)),
  route("POST", /^\/asignaciones-turno$/, (request) => assign(request.body)),
  route("POST", /^\/asignaciones-turno\/quitar$/, (request) => remove(request.body)),
];
