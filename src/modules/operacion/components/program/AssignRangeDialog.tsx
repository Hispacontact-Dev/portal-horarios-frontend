"use client";

import { useId, useState } from "react";

import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { formatDayKey } from "@/lib/utils/date";
import { cn } from "@/lib/utils/cn";
import { weekdayOf } from "@/lib/utils/week";

import type { AbsenceStatus } from "../../types/absenceStatus";
import type { Activity } from "../../types/activity";
import type { IsoDate, Slot, TimeRange, Weekday } from "../../types/primitives";
import type { ProgramCellContent, WeekProgram } from "../../types/program";
import type { ContentRules } from "../../utils/cellConflict";
import { agentsLabel } from "../../utils/format";
import { assignContent, skippedLabel, type AssignResult } from "../../utils/programAssign";
import { chosenRange, rowsInRange, type RangeMode } from "../../utils/programRange";
import { FilterMultiSelect, type FilterOption } from "../shared/FilterMultiSelect";

/**
 * Asignar algo a un horario completo sin marcarlo en la grilla (T-060): qué, de qué hora a qué hora, a
 * quiénes y qué días.
 *
 * Abre con lo que se está mirando —los agentes y las horas marcadas, o los que se ven— y dice cuántos
 * días cambia **antes** de aplicar, con la misma cuenta que después los asigna.
 */
interface AssignRangeDialogProps {
  week: WeekProgram;
  slots: readonly Slot[];
  dates: readonly IsoDate[];
  weekdayLabels: Record<Weekday, string>;
  agents: readonly FilterOption[];
  activities: readonly Activity[];
  statuses: readonly AbsenceStatus[];
  rules: ContentRules;
  initialAgentIds: readonly string[];
  initialDates: readonly IsoDate[];
  initialRange: TimeRange | null;
  onApply: (result: AssignResult, name: string) => void;
  onClose: () => void;
}

const LABEL_CLASS = "mb-1 block text-[11px] uppercase tracking-[.12em] text-[var(--neutral-700)]";
const LINK_CLASS = "text-[12px] text-[var(--accent-700)] underline";

const MODES: readonly { value: RangeMode; label: string }[] = [
  { value: "range", label: "De una hora a otra" },
  { value: "until-end", label: "Hasta el fin del turno" },
  { value: "shift", label: "Todo el turno" },
];

export function AssignRangeDialog({
  week,
  slots,
  dates,
  weekdayLabels,
  agents,
  activities,
  statuses,
  rules,
  initialAgentIds,
  initialDates,
  initialRange,
  onApply,
  onClose,
}: AssignRangeDialogProps) {
  const titleId = useId();
  // "act:<id>" o "abs:<id>": las dos listas van en el mismo selector.
  const [choice, setChoice] = useState("");
  const [mode, setMode] = useState<RangeMode>("range");
  const [start, setStart] = useState(initialRange?.start ?? slots[0]?.slot_start ?? "");
  const [end, setEnd] = useState(initialRange?.end ?? slots[slots.length - 1]?.slot_end ?? "");
  const [agentIds, setAgentIds] = useState(initialAgentIds);
  const [chosenDates, setChosenDates] = useState(initialDates);
  const [keepsAbsences, setKeepsAbsences] = useState(true);

  const id = choice.slice(4);
  const content: ProgramCellContent | null =
    choice === ""
      ? null
      : choice.startsWith("act:")
        ? { kind: "activity", activity_id: id }
        : { kind: "absence", status_id: id };
  const name = [...activities, ...statuses].find((it) => it.id === id)?.name ?? "";

  const range = chosenRange({ mode, start, end }, slots);
  const result =
    content === null || range === null
      ? null
      : assignContent(
          rowsInRange(week, agentIds, chosenDates, range, keepsAbsences),
          content,
          week.slot_minutes,
          rules,
        );
  const skipped = result === null ? null : skippedLabel(result, name, "asigna");

  function toggle<T>(list: readonly T[], item: T): T[] {
    return list.includes(item) ? list.filter((it) => it !== item) : [...list, item];
  }

  /** Lo que falta para aplicar, o qué va a pasar. */
  function summary(): string {
    if (content === null) return "Elegí qué asignar.";
    if (range === null) return "La hora de fin tiene que ser después de la de inicio.";
    if (agentIds.length === 0) return "Elegí al menos un agente.";
    if (chosenDates.length === 0) return "Elegí al menos un día.";
    const count = result?.edits.length ?? 0;
    if (count === 0) return "No cambia nada con esta elección.";
    const changed = new Set(result?.edits.map(({ day }) => day.agent_id)).size;
    return `Cambia ${count === 1 ? "1 día" : `${count} días`} de ${agentsLabel(changed)}.`;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="panel flex w-[min(92vw,600px)] flex-col gap-4 bg-[var(--bg)] px-[22px] py-5"
    >
      <h2 id={titleId} className="font-heading text-[22px] font-semibold uppercase leading-none">
        Asignar por horario
      </h2>

      <div className="flex flex-wrap items-end gap-3">
        <label>
          <span className={LABEL_CLASS}>Qué</span>
          <Select autoFocus value={choice} onChange={(event) => setChoice(event.target.value)}>
            <option value="">Elegí una actividad</option>
            <optgroup label="Actividades">
              {activities.map((it) => (
                <option key={it.id} value={`act:${it.id}`}>
                  {it.name}
                </option>
              ))}
            </optgroup>
            <optgroup label="Estados">
              {statuses.map((it) => (
                <option key={it.id} value={`abs:${it.id}`}>
                  {it.name}
                </option>
              ))}
            </optgroup>
          </Select>
        </label>
        <label>
          <span className={LABEL_CLASS}>Horario</span>
          <Select value={mode} onChange={(event) => setMode(event.target.value as RangeMode)}>
            {MODES.map((it) => (
              <option key={it.value} value={it.value}>
                {it.label}
              </option>
            ))}
          </Select>
        </label>
        {mode !== "shift" && (
          <label>
            <span className={LABEL_CLASS}>Desde</span>
            <Select value={start} onChange={(event) => setStart(event.target.value)}>
              {slots.map(({ slot_start: time }) => (
                <option key={time}>{time}</option>
              ))}
            </Select>
          </label>
        )}
        {mode === "range" && (
          <label>
            <span className={LABEL_CLASS}>Hasta</span>
            <Select value={end} onChange={(event) => setEnd(event.target.value)}>
              {slots.map(({ slot_end: time }) => (
                <option key={time}>{time}</option>
              ))}
            </Select>
          </label>
        )}
      </div>

      <div>
        <span className={LABEL_CLASS}>Días</span>
        <div role="group" aria-label="Días" className="flex flex-wrap">
          {dates.map((date) => (
            <button
              key={date}
              type="button"
              aria-pressed={chosenDates.includes(date)}
              title={formatDayKey(date)}
              onClick={() => setChosenDates(toggle(chosenDates, date))}
              className={cn(
                "h-[34px] border border-l-0 border-[var(--divider)] px-2.5 text-[13px] first:border-l",
                chosenDates.includes(date)
                  ? "bg-[var(--accent-800)] font-semibold text-[var(--bg)]"
                  : "text-[var(--text)] hover:bg-[var(--accent-100)]",
              )}
            >
              {weekdayLabels[weekdayOf(date)]} {date.slice(8)}
            </button>
          ))}
        </div>
      </div>

      <div>
        <span className={LABEL_CLASS}>A quiénes</span>
        <div className="flex items-center gap-3">
          <FilterMultiSelect
            label="Agentes"
            options={agents}
            value={agentIds}
            onToggle={(agentId) => setAgentIds(toggle(agentIds, agentId))}
          />
          <button
            type="button"
            onClick={() => setAgentIds(agents.map((agent) => agent.id))}
            className={LINK_CLASS}
          >
            Toda la campaña
          </button>
          <button type="button" onClick={() => setAgentIds([])} className={LINK_CLASS}>
            Ninguno
          </button>
        </div>
      </div>

      <label className="flex items-center gap-2 text-[13px] text-[var(--text)]">
        <input
          type="checkbox"
          checked={keepsAbsences}
          onChange={(event) => setKeepsAbsences(event.target.checked)}
          className="h-3.5 w-3.5 accent-[var(--accent-700)]"
        />
        Conservar breaks, almuerzos y permisos que ya estén puestos
      </label>

      <div role="status" className="text-[13px] text-[var(--text)]">
        <p>{summary()}</p>
        {skipped !== null && (
          <p className="mt-1 text-[12px] text-[var(--neutral-700)]">{skipped}.</p>
        )}
      </div>

      <footer className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          Cancelar
        </Button>
        <Button
          onClick={() => result !== null && onApply(result, name)}
          disabled={result === null || result.edits.length === 0}
        >
          Asignar
        </Button>
      </footer>
    </div>
  );
}
