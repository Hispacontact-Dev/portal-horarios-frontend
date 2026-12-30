"use client";

import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/ErrorState";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import type { ClassifiedError } from "@/lib/api/errors";

import { weekDatesOf } from "../../engine/week";
import type { RestDateAdjustment, WeekCopyResult } from "../../types/weekCopy";
import { formatOpsDayLabel, formatOpsWeekday, formatTimeRangeLabel } from "../../utils/format";
import { weekCopyCountsLabel } from "../../utils/weekCopy";

/**
 * Lo que la copia va a dejar, antes de escribirla (T-047).
 *
 * Presentacional: lo calculó el backend. Lo único que se decide acá es el día de cada descanso y si
 * se reemplaza lo que el destino ya tenía.
 *
 * **Correr un descanso conserva las horas**: el día que deja de descansar recibe el turno del nuevo día
 * de descanso, y se muestra acá porque es un turno que la semana de origen no tenía. Los que no hay
 * con qué cubrir se muestran como huecos.
 */
interface WeekCopyReviewProps {
  review: WeekCopyResult;
  sourceLabel: string;
  targetLabel: string;
  isBusy: boolean;
  /** El error del último ajuste o del envío. La revisión de abajo es la última buena. */
  error: ClassifiedError | null;
  onAdjustRest: (adjustment: RestDateAdjustment) => void;
  onBack: () => void;
  onConfirm: (replace: boolean) => void;
}

const MUTED_CLASS = "text-[12px] text-[var(--neutral-700)]";
const SECTION_TITLE_CLASS = "text-[13px] font-semibold text-[var(--text)]";
const NOTICE_CLASS =
  "flex flex-col gap-2 border border-[var(--divider)] bg-[var(--accent-100)] px-3 py-2 text-[12px] text-[var(--text)]";
// Una campaña entera no entra en el panel: cada lista se desplaza por su cuenta.
const LIST_CLASS = "flex max-h-[200px] flex-col gap-1 overflow-y-auto text-[12px]";

export function WeekCopyReview({
  review,
  sourceLabel,
  targetLabel,
  isBusy,
  error,
  onAdjustRest,
  onBack,
  onConfirm,
}: WeekCopyReviewProps) {
  const [replace, setReplace] = useState(false);
  const replacedLabel = weekCopyCountsLabel(review.replaced);
  const copiedLabel = weekCopyCountsLabel(review);
  const targetDates = weekDatesOf(review.target_week_start);

  return (
    <div className="mt-4 flex flex-col gap-4">
      <p className="text-[13px] text-[var(--text)]" role="status">
        {copiedLabel === ""
          ? `La semana del ${sourceLabel} no tiene nada de lo elegido para copiar.`
          : `Del ${sourceLabel} al ${targetLabel}: ${copiedLabel}.`}
      </p>

      {/* Escribir encima de lo que ya hay se pide aparte: es lo único de la copia que pierde datos. */}
      {replacedLabel !== "" && (
        <div className={NOTICE_CLASS}>
          <p>
            La semana de destino ya tiene {replacedLabel}. Copiar los borra y deja los de la semana de
            origen.
          </p>
          <div className="flex items-center gap-2.5">
            <Switch
              checked={replace}
              label="Reemplazar lo que ya tiene"
              disabled={isBusy}
              onChange={() => setReplace((it) => !it)}
            />
            <span>Reemplazar lo que ya tiene</span>
          </div>
        </div>
      )}

      {review.rest_moves.length > 0 && (
        <section className="flex flex-col gap-1.5">
          <h3 className={SECTION_TITLE_CLASS}>Descansos ({review.rest_moves.length})</h3>
          <ul className={LIST_CLASS}>
            {review.rest_moves.map((move) => (
              <li
                key={`${move.agent_id}|${move.source_date}`}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-[var(--divider)] py-1"
              >
                <span className="min-w-0 flex-1 truncate" title={move.full_name}>
                  {move.full_name}
                  {!move.has_shift && (
                    <span className="text-[var(--accent-800)]"> · sin turno ese día</span>
                  )}
                </span>
                <span className={MUTED_CLASS}>antes {formatOpsWeekday(move.source_date)}</span>
                <Select
                  value={move.target_date}
                  disabled={isBusy}
                  aria-label={`Día de descanso de ${move.full_name}`}
                  onChange={(event) =>
                    onAdjustRest({
                      agent_id: move.agent_id,
                      source_date: move.source_date,
                      target_date: event.target.value,
                    })
                  }
                  className="h-[30px] w-[190px] text-[12px]"
                >
                  {targetDates.map((date) => (
                    <option key={date} value={date}>
                      {formatOpsDayLabel(date)}
                    </option>
                  ))}
                </Select>
              </li>
            ))}
          </ul>
        </section>
      )}

      {review.filled_shifts.length > 0 && (
        <section className="flex flex-col gap-1.5">
          <h3 className={SECTION_TITLE_CLASS}>
            Días que reciben turno ({review.filled_shifts.length})
          </h3>
          <p className={MUTED_CLASS}>
            Dejan de ser descanso y toman el turno del nuevo día de descanso, para que el agente
            conserve sus horas.
          </p>
          <ul className={LIST_CLASS}>
            {review.filled_shifts.map((shift) => (
              <li key={`${shift.agent_id}|${shift.date}`}>
                {shift.full_name} · {formatOpsDayLabel(shift.date)} · {formatTimeRangeLabel(shift)}
                <span className={MUTED_CLASS}> · el del {formatOpsWeekday(shift.from_date)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {review.days_without_shift.length > 0 && (
        <section className="flex flex-col gap-1.5">
          <h3 className={SECTION_TITLE_CLASS}>
            Días que quedan sin turno ni descanso ({review.days_without_shift.length})
          </h3>
          <p className={MUTED_CLASS}>
            Dejan de ser descanso y no hay un turno que pasarles. Se pueden completar después en la
            matriz de turnos.
          </p>
          <ul className={LIST_CLASS}>
            {review.days_without_shift.map((day) => (
              <li key={`${day.agent_id}|${day.date}`}>
                {day.full_name} · {formatOpsDayLabel(day.date)}
              </li>
            ))}
          </ul>
        </section>
      )}

      {review.skipped.length > 0 && (
        <section className="flex flex-col gap-1.5">
          <h3 className={SECTION_TITLE_CLASS}>No se copia ({review.skipped.length})</h3>
          <ul className={LIST_CLASS}>
            {review.skipped.map((item, index) => (
              <li key={`${index}|${item.agent_id}`}>
                {item.full_name}
                {item.skipped_date !== null && ` · ${formatOpsDayLabel(item.skipped_date)}`}
                <span className={MUTED_CLASS}> · {item.reason}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {error !== null && <ErrorState message={error.message} />}

      <footer className="flex flex-wrap items-center justify-end gap-2 pt-1">
        <Button variant="secondary" onClick={onBack} disabled={isBusy}>
          Volver
        </Button>
        <Button
          onClick={() => onConfirm(replace)}
          disabled={isBusy || copiedLabel === "" || (replacedLabel !== "" && !replace)}
        >
          {isBusy ? "Un momento…" : "Copiar la semana"}
        </Button>
      </footer>
    </div>
  );
}
