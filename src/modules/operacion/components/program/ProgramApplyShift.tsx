"use client";

import { Select } from "@/components/ui/Select";

import type { ApplyShiftToDaysResult } from "../../engine/program";
import type { AbsenceStatus } from "../../types/absenceStatus";
import type { ShiftTemplate } from "../../types/shift";
import type { ProgramShiftApplyChoices } from "../../hooks/useProgramShiftApply";

/**
 * Elegir el turno con el que se genera el día y aplicarlo a toda la campaña.
 *
 * Lo que se elige acá es **de dónde salen el break y el almuerzo**, no la jornada: la jornada de cada
 * agente-día es la que ya tiene asignada. El copy lo dice porque es lo que evita la lectura de que
 * aplicar un turno reasigna horarios, que no es lo que hace.
 *
 * Las listas llegan filtradas y ordenadas: el componente las pinta como vienen.
 */
interface ProgramApplyShiftProps {
  choices: ProgramShiftApplyChoices;
  onChoose: (field: keyof ProgramShiftApplyChoices, value: string) => void;
  templates: readonly ShiftTemplate[];
  templatesLoading: boolean;
  templatesError: string | null;
  template: ShiftTemplate | null;
  statuses: readonly AbsenceStatus[];
  blockedBy: string | null;
  lastResult: ApplyShiftToDaysResult | null;
  /** Cuántos agentes tiene la semana en pantalla, para nombrar el alcance del botón. */
  agentCount: number;
  onApplyAll: () => void;
}

const LABEL_CLASS = "mb-1 block text-[11px] uppercase tracking-[.12em] text-[var(--neutral-700)]";

/** "Break de 15 min a las 10:00 · Almuerzo de 60 min a las 12:00", o que no tiene ninguno. */
function breaksLabel(template: ShiftTemplate): string {
  if (template.breaks.length === 0) return "Este turno no tiene descansos intradía configurados.";

  return template.breaks
    .map(
      (it) =>
        `${it.kind === "lunch" ? "Almuerzo" : "Break"} de ${it.duration_minutes} min a las ${it.start}`,
    )
    .join(" · ");
}

/** Qué pasó al aplicar, en una línea. Sin tramos perdidos no dice nada de tramos perdidos. */
function resultLabel(result: ApplyShiftToDaysResult): string {
  const parts = [
    `${result.applied.length} ${result.applied.length === 1 ? "día generado" : "días generados"}`,
  ];
  if (result.clipped > 0) parts.push(`${result.clipped} recortados por el turno`);
  if (result.dropped > 0) parts.push(`${result.dropped} descartados`);
  if (result.skipped > 0) {
    parts.push(`${result.skipped} sin jornada ese día`);
  }

  return parts.join(" · ");
}

export function ProgramApplyShift({
  choices,
  onChoose,
  templates,
  templatesLoading,
  templatesError,
  template,
  statuses,
  blockedBy,
  lastResult,
  agentCount,
  onApplyAll,
}: ProgramApplyShiftProps) {
  // Solo se piden los estados que el turno elegido va a usar: pedir el del almuerzo para un turno
  // que no almuerza sería pedir una decisión que no se va a aplicar a nada.
  const needsBreak = template?.breaks.some((it) => it.kind === "break") ?? false;
  const needsLunch = template?.breaks.some((it) => it.kind === "lunch") ?? false;

  return (
    <section className="panel anim-up px-[22px] py-5" style={{ animationDelay: ".13s" }}>
      <header className="mb-3">
        <h2 className="text-[13px] font-semibold tracking-wide text-[var(--text)]">
          Aplicar un turno a la grilla
        </h2>
        <p className="mt-1 text-[12px] text-[var(--neutral-700)]">
          Genera el día de cada agente sobre la jornada que ya tiene asignada: del turno elegido se
          toman solo el break y el almuerzo. Lo que ya estaba asignado se conserva, salvo lo que
          quede fuera de la jornada o debajo de un descanso. Queda en el borrador hasta que lo
          guardes.
        </p>
      </header>

      {templatesError !== null && (
        <p className="mb-3 text-[12px] text-[var(--accent-800)]">
          No se pudo cargar la biblioteca de turnos: {templatesError}
        </p>
      )}

      <div className="flex flex-wrap items-end gap-4">
        <label>
          <span className={LABEL_CLASS}>Turno</span>
          <Select
            value={choices.templateId}
            onChange={(event) => onChoose("templateId", event.target.value)}
            disabled={templatesLoading || templates.length === 0}
          >
            <option value="">
              {templatesLoading
                ? "Cargando la biblioteca…"
                : templates.length === 0
                  ? "No hay turnos en circulación"
                  : "Elegí un turno"}
            </option>
            {templates.map((it) => (
              <option key={it.id} value={it.id}>
                {it.name} ({it.start}–{it.end})
              </option>
            ))}
          </Select>
        </label>

        {needsBreak && (
          <label>
            <span className={LABEL_CLASS}>El break se programa como</span>
            <Select
              value={choices.breakStatusId}
              onChange={(event) => onChoose("breakStatusId", event.target.value)}
            >
              <option value="">Elegí un estado</option>
              {statuses.map((status) => (
                <option key={status.id} value={status.id}>
                  {status.name}
                </option>
              ))}
            </Select>
          </label>
        )}

        {needsLunch && (
          <label>
            <span className={LABEL_CLASS}>El almuerzo se programa como</span>
            <Select
              value={choices.lunchStatusId}
              onChange={(event) => onChoose("lunchStatusId", event.target.value)}
            >
              <option value="">Elegí un estado</option>
              {statuses.map((status) => (
                <option key={status.id} value={status.id}>
                  {status.name}
                </option>
              ))}
            </Select>
          </label>
        )}

        <button
          type="button"
          onClick={onApplyAll}
          disabled={blockedBy !== null || agentCount === 0}
          className="h-[38px] border border-[var(--accent)] px-4 text-sm text-[var(--accent-700)] hover:bg-[var(--accent-100)] disabled:opacity-45"
        >
          Aplicar al día de los {agentCount} agentes
        </button>
      </div>

      {template !== null && (
        <p className="mt-3 text-[12px] text-[var(--neutral-700)]">{breaksLabel(template)}</p>
      )}

      {/* Lo que falta se dice en texto y no solo deshabilitando el botón: un control gris sin
          explicación deja a quien programa adivinando qué le falta. */}
      {blockedBy !== null && (
        <p className="mt-3 text-[12px] text-[var(--neutral-700)]">{blockedBy}</p>
      )}

      {lastResult !== null && (
        <p role="status" className="mt-3 text-[12px] text-[var(--accent-700)]">
          {resultLabel(lastResult)}
        </p>
      )}
    </section>
  );
}
