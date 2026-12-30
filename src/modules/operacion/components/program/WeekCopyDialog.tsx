"use client";

import { useId, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/ErrorState";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";

import { useWeekCopy } from "../../hooks/useWeekCopy";
import type { IsoDate } from "../../types/primitives";
import type { WeekCopyPart } from "../../types/weekCopy";
import { formatDateRangeLabel } from "../../utils/format";
import { weekEndOf } from "../../utils/shiftAssignmentForm";
import {
  initialWeekCopyValues,
  weekCopyCountsLabel,
  weekCopyProblem,
  type WeekCopyValues,
} from "../../utils/weekCopy";
import { WeekCopyReview } from "./WeekCopyReview";

/**
 * Armar una semana a partir de otra (T-047): qué semana, qué se copia y si los descansos rotan.
 *
 * **Dos etapas**, igual que las asignaciones masivas: el formulario arma el pedido y la revisión dice
 * qué queda antes de escribir. La semana de origen no se toca y la de destino queda en construcción.
 */
interface WeekCopyDialogProps {
  campaignId: string;
  /** La semana que se está mirando, de la que salen el origen y el destino de arranque. */
  weekStart: IsoDate;
  isPublished: boolean;
  /** Los lunes que se pueden elegir, en orden. */
  weeks: readonly IsoDate[];
  /** Si esa semana tiene cambios sin guardar en esta pantalla: copiar encima los dejaría viejos. */
  hasUnsavedChanges: (weekStart: IsoDate) => boolean;
  /** Lleva la pantalla a la semana copiada. */
  onOpenWeek: (weekStart: IsoDate) => void;
  onClose: () => void;
}

const HINT_CLASS = "text-[12px] text-[var(--neutral-700)]";
const LABEL_CLASS = "flex flex-col gap-1.5 text-[13px] text-[var(--text)]";

const PART_LABEL: Record<WeekCopyPart, string> = {
  shifts: "Turnos",
  rests: "Descansos",
  activities: "Actividades por franja",
};

function weekLabel(weekStart: IsoDate): string {
  return formatDateRangeLabel(weekStart, weekEndOf(weekStart));
}

export function WeekCopyDialog({
  campaignId,
  weekStart,
  isPublished,
  weeks,
  hasUnsavedChanges,
  onOpenWeek,
  onClose,
}: WeekCopyDialogProps) {
  const titleId = useId();
  const [values, setValues] = useState<WeekCopyValues>(() =>
    initialWeekCopyValues(weekStart, isPublished),
  );
  const [problem, setProblem] = useState<string | null>(null);
  const copy = useWeekCopy(campaignId);

  function change(next: Partial<WeekCopyValues>) {
    setValues((prev) => ({ ...prev, ...next }));
    setProblem(null);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const found =
      weekCopyProblem(values) ??
      (hasUnsavedChanges(values.target)
        ? "La semana de destino tiene cambios sin guardar en esta pantalla: guardalos o descartalos antes de copiar."
        : null);
    setProblem(found);
    if (found === null) void copy.requestReview(values);
  }

  /** Un lunes en su lista. El de arranque puede caer fuera del rango, y tiene que poder verse. */
  function weekOptions(selected: IsoDate) {
    const all = weeks.includes(selected) ? weeks : [...weeks, selected].sort();
    return all.map((week) => (
      <option key={week} value={week}>
        {weekLabel(week)}
      </option>
    ));
  }

  const title =
    copy.result !== null
      ? "Semana copiada"
      : copy.review !== null
        ? "Revisar la copia"
        : "Copiar una semana";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="panel max-h-[85vh] w-[min(92vw,620px)] overflow-y-auto bg-[var(--bg)] px-[22px] py-5"
    >
      <h2 id={titleId} className="font-heading text-[22px] font-semibold uppercase leading-none">
        {title}
      </h2>

      {copy.result !== null ? (
        <div className="mt-4 flex flex-col gap-4 text-[13px] text-[var(--text)]">
          <p role="status">
            La semana del {weekLabel(copy.result.target_week_start)} quedó con{" "}
            {weekCopyCountsLabel(copy.result)}. Está en construcción: los agentes no la ven hasta que
            se publique.
          </p>
          <footer className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>
              Cerrar
            </Button>
            <Button onClick={() => onOpenWeek(values.target)}>Ver la semana</Button>
          </footer>
        </div>
      ) : copy.review !== null ? (
        <WeekCopyReview
          review={copy.review}
          sourceLabel={weekLabel(values.source)}
          targetLabel={weekLabel(values.target)}
          isBusy={copy.isBusy}
          error={copy.error}
          onAdjustRest={(adjustment) => void copy.adjustRest(values, adjustment)}
          onBack={copy.reset}
          onConfirm={(replace) => void copy.confirm(values, replace)}
        />
      ) : (
        <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-4" noValidate>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className={LABEL_CLASS}>
              Copiar de
              <Select
                value={values.source}
                onChange={(event) => change({ source: event.target.value })}
              >
                {weekOptions(values.source)}
              </Select>
              <span className={HINT_CLASS}>Esta semana no se modifica.</span>
            </label>
            <label className={LABEL_CLASS}>
              A la semana
              <Select
                value={values.target}
                onChange={(event) => change({ target: event.target.value })}
              >
                {weekOptions(values.target)}
              </Select>
              <span className={HINT_CLASS}>Queda en construcción. No puede estar publicada.</span>
            </label>
          </div>

          <fieldset className="flex flex-col gap-2 border border-[var(--divider)] px-3 py-3">
            <legend className="px-1 text-[13px] font-semibold text-[var(--text)]">Qué copiar</legend>
            {(Object.keys(PART_LABEL) as WeekCopyPart[]).map((part) => (
              <label key={part} className="flex items-center gap-2.5 text-[13px]">
                <input
                  type="checkbox"
                  checked={values.include[part]}
                  onChange={() =>
                    change({ include: { ...values.include, [part]: !values.include[part] } })
                  }
                  className="h-3.5 w-3.5 accent-[var(--accent-700)]"
                />
                {PART_LABEL[part]}
              </label>
            ))}
          </fieldset>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2.5">
              <Switch
                checked={values.include.rests && values.rotateRests}
                label="Rotar los descansos un día"
                disabled={!values.include.rests}
                onChange={() => change({ rotateRests: !values.rotateRests })}
              />
              <span className="text-[13px] text-[var(--text)]">Rotar los descansos un día</span>
            </div>
            <span className={HINT_CLASS}>
              Quien descansó el martes descansa el miércoles, y el del domingo pasa al lunes. En la
              revisión se puede cambiar el día de cada uno.
            </span>
          </div>

          {problem !== null && (
            <p className="text-xs text-[var(--accent-800)]" role="alert">
              {problem}
            </p>
          )}
          {copy.error !== null && <ErrorState message={copy.error.message} />}

          <footer className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <Button type="button" variant="secondary" onClick={onClose} disabled={copy.isBusy}>
              Cancelar
            </Button>
            <Button type="submit" disabled={copy.isBusy}>
              {copy.isBusy ? "Revisando…" : "Revisar la copia"}
            </Button>
          </footer>
        </form>
      )}
    </div>
  );
}
