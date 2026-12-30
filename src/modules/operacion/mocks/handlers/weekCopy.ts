// Mock de `POST /semanas/copiar` (T-047). Contrato: acuerdo §14.
//
// Sigue las mismas reglas que `ops_week_copy_service` del backend: la revisión y la copia son el
// mismo cálculo, y lo que cambia es si al final se escribe.

import { parseISODate } from "@/lib/utils/week";

import { isAlignedToSlot } from "../../engine/slots";
import { minutesOf } from "../../engine/time";
import { weekDatesOf } from "../../engine/week";
import type { Agent } from "../../types/agent";
import type { DayProgram, ProgramSegment } from "../../types/program";
import type { Rest } from "../../types/rest";
import { weekCopyInputSchema, type WeekCopyResult } from "../../types/weekCopy";
import type { MockShiftAssignment } from "../assignments";
import { mockError, parseMockBody, route, type OpsMockRoute } from "../http";
import { auditOnUpdate, recordHistory, requireUsableCampaign, store } from "../store";
import { publicationOf } from "./publications";

type Skipped = WeekCopyResult["skipped"][number];

function requireMonday(weekStart: string): void {
  if (parseISODate(weekStart).getDay() !== 1) {
    throw mockError(422, "La semana tiene que empezar un lunes");
  }
}

function copyWeek(body: unknown): WeekCopyResult {
  const input = parseMockBody(weekCopyInputSchema, body);
  requireMonday(input.source_week_start);
  requireMonday(input.target_week_start);
  const campaign = requireUsableCampaign(input.campaign_id);
  if (input.source_week_start === input.target_week_start) {
    throw mockError(422, "La semana de destino tiene que ser distinta de la de origen");
  }
  if (publicationOf(input.campaign_id, input.target_week_start).state === "published") {
    throw mockError(409, "La semana de destino ya está publicada");
  }

  const state = store();
  const includes = new Set(input.include);
  const sourceDates = weekDatesOf(input.source_week_start);
  const targetDates = weekDatesOf(input.target_week_start);
  const moved = (date: string): string => targetDates[sourceDates.indexOf(date)];

  const agents = state.agents.filter((it) => it.campaign_id === input.campaign_id);
  const active = new Map<string, Agent>(
    agents.filter((it) => it.status === "active").map((it) => [it.id, it]),
  );
  const inWeek = <T extends { agent_id: string; date: string }>(
    items: readonly T[],
    dates: readonly string[],
  ): T[] => items.filter((it) => active.has(it.agent_id) && dates.includes(it.date));
  const nameOf = (agentId: string): string => active.get(agentId)?.full_name ?? agentId;

  const skipped: Skipped[] = agents
    .filter(
      (agent) =>
        agent.status === "inactive" &&
        [
          ...(includes.has("shifts") ? state.shiftAssignments : []),
          ...(includes.has("rests") ? state.rests : []),
          ...(includes.has("activities") ? state.dayPrograms : []),
        ].some((it) => it.agent_id === agent.id && sourceDates.includes(it.date)),
    )
    .map((agent) => ({
      agent_id: agent.id,
      full_name: agent.full_name,
      skipped_date: null,
      reason: "El agente está inactivo",
    }));

  const shifts: MockShiftAssignment[] = includes.has("shifts")
    ? inWeek(state.shiftAssignments, sourceDates).map((it) => ({ ...it, date: moved(it.date) }))
    : [];
  const withShift = new Set(
    (includes.has("shifts") ? shifts : inWeek(state.shiftAssignments, targetDates)).map(
      (it) => `${it.agent_id}|${it.date}`,
    ),
  );

  if (input.rest_dates.some((it) => !targetDates.includes(it.target_date))) {
    throw mockError(422, "Los descansos solo se pueden ajustar a días de la semana de destino");
  }
  const enabledStatuses = new Set(
    state.absenceStatuses.filter((it) => it.is_enabled).map((it) => it.id),
  );
  const sourceRests = includes.has("rests") ? inWeek(state.rests, sourceDates) : [];
  const rests: Rest[] = [];
  const restMoves: WeekCopyResult["rest_moves"] = [];
  const resting = new Set<string>();
  for (const rest of sourceRests) {
    const index = (sourceDates.indexOf(rest.date) + input.rest_shift_days) % targetDates.length;
    const date =
      input.rest_dates.find((it) => it.agent_id === rest.agent_id && it.source_date === rest.date)
        ?.target_date ?? targetDates[index];
    const full_name = nameOf(rest.agent_id);
    if (!enabledStatuses.has(rest.status_id)) {
      skipped.push({
        agent_id: rest.agent_id,
        full_name,
        skipped_date: date,
        reason: "El estado con el que estaba registrado el descanso está deshabilitado",
      });
      continue;
    }
    const key = `${rest.agent_id}|${date}`;
    if (resting.has(key)) {
      throw mockError(422, `${full_name} quedaría con dos descansos el mismo día`);
    }
    resting.add(key);
    rests.push({ ...rest, date });
    restMoves.push({
      agent_id: rest.agent_id,
      full_name,
      source_date: rest.date,
      target_date: date,
      has_shift: withShift.has(key),
    });
  }

  // El día que deja de descansar recibe el turno del nuevo día de descanso, si no tenía uno: así
  // correr el descanso no le quita horas a nadie. Se copia y no se mueve, igual que el backend.
  const filledShifts: WeekCopyResult["filled_shifts"] = [];
  for (const move of includes.has("shifts") ? restMoves : []) {
    const freed = moved(move.source_date);
    const key = `${move.agent_id}|${freed}`;
    const shift = shifts.find(
      (it) => it.agent_id === move.agent_id && it.date === move.target_date,
    );
    if (shift === undefined || withShift.has(key) || resting.has(key)) continue;
    shifts.push({ ...shift, date: freed });
    withShift.add(key);
    filledShifts.push({
      agent_id: move.agent_id,
      full_name: move.full_name,
      date: freed,
      from_date: move.target_date,
      start: shift.start,
      end: shift.end,
    });
  }

  const enabledActivities = new Set(
    state.activities
      .filter((it) => it.campaign_id === input.campaign_id && it.is_enabled)
      .map((it) => it.id),
  );
  const range = { start: campaign.operating_start, end: campaign.operating_end };
  const usable = (segment: ProgramSegment, agent: Agent): boolean => {
    const { content } = segment;
    return (
      minutesOf(segment.start) >= minutesOf(range.start) &&
      minutesOf(segment.end) <= minutesOf(range.end) &&
      isAlignedToSlot(segment.start, range, campaign.slot_minutes) &&
      isAlignedToSlot(segment.end, range, campaign.slot_minutes) &&
      (content.kind === "activity"
        ? enabledActivities.has(content.activity_id) &&
          agent.allowed_activity_ids.includes(content.activity_id)
        : enabledStatuses.has(content.status_id))
    );
  };
  const programs: DayProgram[] = [];
  for (const day of includes.has("activities") ? inWeek(state.dayPrograms, sourceDates) : []) {
    const agent = active.get(day.agent_id);
    if (agent === undefined || day.segments.length === 0) continue;
    const segments = day.segments.filter((it) => usable(it, agent));
    const date = moved(day.date);
    if (segments.length < day.segments.length) {
      skipped.push({
        agent_id: agent.id,
        full_name: agent.full_name,
        skipped_date: date,
        reason:
          "Se quitaron tramos con actividades o estados que ya no se le pueden programar, o fuera del horario de la campaña",
      });
    }
    if (segments.length > 0) {
      programs.push({ ...day, date, segments, updated_at: auditOnUpdate().updated_at });
    }
  }

  const replaced = {
    shifts: includes.has("shifts") ? inWeek(state.shiftAssignments, targetDates).length : 0,
    rests: includes.has("rests") ? inWeek(state.rests, targetDates).length : 0,
    // El store siembra también los días sin programar; el backend no los guarda.
    day_programs: includes.has("activities")
      ? inWeek(state.dayPrograms, targetDates).filter((it) => it.updated_at !== null).length
      : 0,
  };

  if (!input.dry_run) {
    if (shifts.length + rests.length + programs.length === 0) {
      throw mockError(422, "La semana de origen no tiene nada para copiar");
    }
    if (!input.replace && replaced.shifts + replaced.rests + replaced.day_programs > 0) {
      throw mockError(409, "La semana de destino ya tiene datos de lo que se quiere copiar");
    }
    const outside = (it: { agent_id: string; date: string }): boolean =>
      !(active.has(it.agent_id) && targetDates.includes(it.date));
    if (includes.has("shifts")) {
      state.shiftAssignments = [...state.shiftAssignments.filter(outside), ...shifts];
    }
    if (includes.has("rests")) state.rests = [...state.rests.filter(outside), ...rests];
    if (includes.has("activities")) {
      state.dayPrograms = [...state.dayPrograms.filter(outside), ...programs];
    }
    recordHistory(
      "week_publication",
      `${input.campaign_id}:${input.target_week_start}`,
      "copy_week",
      [{ field: "source_week_start", old_value: null, new_value: input.source_week_start }],
    );
  }

  return {
    campaign_id: input.campaign_id,
    source_week_start: input.source_week_start,
    target_week_start: input.target_week_start,
    applied: !input.dry_run,
    shifts: shifts.length,
    rests: rests.length,
    day_programs: programs.length,
    replaced,
    rest_moves: restMoves.sort((a, b) => a.full_name.localeCompare(b.full_name, "es")),
    filled_shifts: filledShifts,
    days_without_shift: sourceRests
      .map((it) => ({ agent_id: it.agent_id, full_name: nameOf(it.agent_id), date: moved(it.date) }))
      .filter((it) => {
        const key = `${it.agent_id}|${it.date}`;
        return !resting.has(key) && !withShift.has(key);
      }),
    skipped,
  };
}

export const WEEK_COPY_ROUTES: OpsMockRoute[] = [
  route("POST", /^\/semanas\/copiar$/, (request) => copyWeek(request.body)),
];
