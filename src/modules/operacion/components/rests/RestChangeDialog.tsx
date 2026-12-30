"use client";

import { useId, useState } from "react";

import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/ErrorState";
import { Select } from "@/components/ui/Select";

import { useCampaignActivities } from "../../hooks/useCampaignActivities";
import { useRestChange } from "../../hooks/useRestChange";
import type { IsoDate } from "../../types/primitives";
import type { WeekProgram } from "../../types/program";
import { agentsLabel, formatOpsDayLabel, formatTimeRangeLabel } from "../../utils/format";
import { restChangeImpact, restDayOptions, type CoverageShift } from "../../utils/restChange";
import type { RestMatrixRow } from "../../utils/restMatrix";
import { formatHours } from "../../utils/shiftAssignmentForm";

/**
 * Mover a otro día o quitar un descanso ya asignado (T-045).
 *
 * **Dice qué cambia antes de guardar**: la jornada y las horas que pierde el día nuevo, y cómo queda
 * la cobertura estimada de los dos días. Avisa y no bloquea: si conviene dejar una hora con menos
 * gente es una decisión de Planeación.
 *
 * Solo ofrece días de la semana que se está mirando, que es la que tiene leída la programación contra
 * la que se valida.
 */
interface RestChangeDialogProps {
  week: WeekProgram;
  /** La fila del agente en la matriz: de ahí salen los días a los que puede ir el descanso. */
  row: RestMatrixRow;
  /** El día que hoy descansa. */
  date: IsoDate;
  /** Se llama con el resultado escrito en una línea, cuando el cambio quedó guardado. */
  onSaved: (message: string) => void;
  onClose: () => void;
}

const REMOVE = "remove";
const MUTED_CLASS = "text-[12px] text-[var(--neutral-700)]";

/** "Cobertura del martes 29/12/2026: a las 10:00 pasa de 5 agentes a 4 agentes." */
function coverageLine(date: IsoDate, shift: CoverageShift): string {
  return (
    `Cobertura del ${formatOpsDayLabel(date)}: a las ${shift.hour} pasa de ` +
    `${agentsLabel(shift.before)} a ${agentsLabel(shift.after)}.`
  );
}

export function RestChangeDialog({ week, row, date, onSaved, onClose }: RestChangeDialogProps) {
  const titleId = useId();
  // Vacío hasta elegir: ni mover ni quitar es "lo normal" como para venir marcado.
  const [choice, setChoice] = useState<string>("");
  const change = useRestChange(row.agentId, date);
  const catalog = useCampaignActivities(week.campaign_id);

  const target = choice === "" || choice === REMOVE ? null : choice;
  const impact =
    choice === "" ? null : restChangeImpact(week, row.agentId, date, target, catalog.activities);

  async function handleConfirm() {
    if (!(await change.apply(target))) return;
    onSaved(
      target === null
        ? `${row.fullName} ya no descansa el ${formatOpsDayLabel(date)}`
        : `El descanso de ${row.fullName} pasó al ${formatOpsDayLabel(target)}`,
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="panel max-h-[85vh] w-[min(92vw,460px)] overflow-y-auto bg-[var(--bg)] px-[22px] py-5"
    >
      <h2 id={titleId} className="font-heading text-[22px] font-semibold uppercase leading-none">
        Modificar descanso
      </h2>

      <div className="mt-4 flex flex-col gap-4">
        <p className="text-[13px] text-[var(--text)]">
          <strong>{row.fullName}</strong> descansa el {formatOpsDayLabel(date)}.
        </p>

        {/* Un 409 —alguien le puso un descanso al día elegido— o un 404 —ya no está— se muestran acá
            y el panel sigue abierto. */}
        {change.error !== null && <ErrorState message={change.error.message} />}

        <label className="flex flex-col gap-1.5 text-[13px] text-[var(--text)]">
          Qué hacer con el descanso
          <Select
            value={choice}
            disabled={change.isSaving}
            onChange={(event) => setChoice(event.target.value)}
          >
            <option value="">Elegir…</option>
            {restDayOptions(row, date).map((option) => (
              <option key={option.date} value={option.date} disabled={option.block !== null}>
                {`Mover al ${formatOpsDayLabel(option.date)}`}
                {option.block !== null && ` · ${option.block}`}
              </option>
            ))}
            <option value={REMOVE}>Quitar el descanso</option>
          </Select>
          <span className={MUTED_CLASS}>
            Solo se puede mover a un día de esta semana que tenga turno y no tenga descanso.
          </span>
        </label>

        {impact !== null && (
          <section
            className="flex flex-col gap-1.5 border-t border-[var(--divider)] pt-3 text-[13px]"
            role="status"
          >
            <h3 className="font-semibold">Qué cambia</h3>
            <p>
              El {formatOpsDayLabel(date)} deja de ser descanso y recupera el turno y la
              programación que tuviera guardados.
            </p>
            {target !== null && impact.lostShift !== null && (
              <p>
                El {formatOpsDayLabel(target)} queda sin su turno de{" "}
                {formatTimeRangeLabel(impact.lostShift)} ({formatHours(impact.lostHours)} menos).
              </p>
            )}
            {catalog.error !== null ? (
              <p className={MUTED_CLASS}>
                No se pudo estimar la cobertura: falló la lectura de las actividades.
              </p>
            ) : catalog.isLoading ? (
              <p className={MUTED_CLASS}>Calculando la cobertura…</p>
            ) : (
              <>
                {impact.fromCoverage !== null && <p>{coverageLine(date, impact.fromCoverage)}</p>}
                {target !== null && impact.toCoverage !== null && (
                  <p>{coverageLine(target, impact.toCoverage)}</p>
                )}
                <p className={MUTED_CLASS}>
                  {impact.fromCoverage === null && impact.toCoverage === null
                    ? "La cobertura estimada no cambia: no hay actividades programadas para el agente en esos días."
                    : "Es la hora con menos agentes entre las que cambian, según lo programado hoy."}
                </p>
              </>
            )}
          </section>
        )}

        <div className="flex items-center justify-end gap-2.5 border-t border-[var(--divider)] pt-4">
          <Button type="button" variant="secondary" onClick={onClose} disabled={change.isSaving}>
            Volver
          </Button>
          <Button
            type="button"
            onClick={() => void handleConfirm()}
            disabled={choice === "" || change.isSaving}
          >
            {change.isSaving
              ? "Guardando…"
              : choice === REMOVE
                ? "Quitar descanso"
                : "Mover descanso"}
          </Button>
        </div>
      </div>
    </div>
  );
}
