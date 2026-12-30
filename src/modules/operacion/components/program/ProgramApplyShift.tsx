"use client";

import { useId } from "react";

import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";

import type { ApplyShiftToDaysResult } from "../../engine/program";
import type { AbsenceStatus } from "../../types/absenceStatus";
import type { ShiftTemplate } from "../../types/shift";
import type { ProgramShiftApplyChoices } from "../../hooks/useProgramShiftApply";

/**
 * Elegir el turno con el que se genera el día y aplicarlo, en un diálogo.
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
  /** A quién se le aplica, en palabras: "136 agentes · Mié 30/12/2026". */
  scopeLabel: string;
  onApply: () => void;
  onClose: () => void;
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
export function applyResultLabel(result: ApplyShiftToDaysResult): string {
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
  scopeLabel,
  onApply,
  onClose,
}: ProgramApplyShiftProps) {
  const titleId = useId();
  // Solo se piden los estados que el turno elegido va a usar: pedir el del almuerzo para un turno
  // que no almuerza sería pedir una decisión que no se va a aplicar a nada.
  const needsBreak = template?.breaks.some((it) => it.kind === "break") ?? false;
  const needsLunch = template?.breaks.some((it) => it.kind === "lunch") ?? false;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="panel w-[min(92vw,560px)] bg-[var(--bg)] px-[22px] py-5"
    >
      <header className="mb-4">
        <h2 id={titleId} className="font-heading text-[22px] font-semibold uppercase leading-none">
          Poner breaks y almuerzos
        </h2>
        <p className="mt-3 text-[13px] text-[var(--text)]">{scopeLabel}</p>
        <p className="mt-1 text-[12px] text-[var(--neutral-700)]">
          Se toman del turno que elijas. La jornada de cada agente y lo ya programado no cambian,
          salvo donde caiga un descanso.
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
      </div>

      {template !== null && (
        <p className="mt-3 text-[12px] text-[var(--neutral-700)]">{breaksLabel(template)}</p>
      )}

      {/* Lo que falta se dice en texto y no solo deshabilitando el botón: un control gris sin
          explicación deja a quien programa adivinando qué le falta. */}
      {blockedBy !== null && (
        <p className="mt-3 text-[12px] text-[var(--neutral-700)]">{blockedBy}</p>
      )}

      <footer className="mt-5 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          Cancelar
        </Button>
        <Button onClick={onApply} disabled={blockedBy !== null}>
          Aplicar
        </Button>
      </footer>
    </div>
  );
}
