"use client";

import type { IsoDate } from "../../types/primitives";
import { formatOpsDayLabel, formatOpsWeekday } from "../../utils/format";
import type { RestMatrixRow } from "../../utils/restMatrix";
import {
  restWeekIssuesLabel,
  type RestAgentIssue,
  type RestWeekIssues,
} from "../../utils/restWeekIssues";

/**
 * Las validaciones de los descansos de la semana (T-049).
 *
 * **No valida nada**: pinta lo que armó `buildRestWeekIssues`. Mismo reparto y mismas palabras que el
 * panel de los turnos (T-040): lo que hay que corregir va separado de lo que solo hay que mirar.
 *
 * Cada hallazgo lleva a donde se resuelve: el conflicto abre el panel de modificar de ese día, y el
 * día cargado muestra quiénes descansan.
 */
interface RestWeekIssuesPanelProps {
  issues: RestWeekIssues;
  /** Muestra quiénes descansan ese día. */
  onSelectDate: (date: IsoDate) => void;
  /** Pide mover o quitar un descanso. Sin esto los conflictos solo se leen. */
  onModify?: (row: RestMatrixRow, date: IsoDate) => void;
}

const MUTED_CLASS = "text-[12px] text-[var(--neutral-700)]";
const GROUP_TITLE_CLASS = "text-[12px] font-semibold uppercase tracking-[.1em]";
const ACTION_CLASS = "text-[12px] font-medium text-[var(--accent-700)] hover:underline";
// Una semana recién armada puede tener a media campaña sin descanso: la lista se desplaza en vez de
// empujar la matriz fuera de la pantalla.
const LIST_CLASS = "flex max-h-[180px] flex-col gap-1 overflow-y-auto text-[12px] text-[var(--text)]";

function issueKey(issue: RestAgentIssue): string {
  return `${issue.rule}-${issue.row.agentId}`;
}

export function RestWeekIssuesPanel({ issues, onSelectDate, onModify }: RestWeekIssuesPanelProps) {
  const { conflicts, withoutRest, crowdedDays, unavailable } = issues;

  return (
    <section
      aria-label="Validaciones de los descansos"
      className="flex flex-col gap-3 border border-[var(--divider)] px-4 py-3"
    >
      <header className="flex flex-col gap-1">
        <h3 className="font-heading text-[13px] font-semibold uppercase tracking-[.04em]">
          Validaciones de los descansos
        </h3>
        <p className={MUTED_CLASS} role="status">
          {restWeekIssuesLabel(issues)}
        </p>
      </header>

      {conflicts.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <h4 className={`${GROUP_TITLE_CLASS} text-[var(--accent-800)]`}>
            Hay que corregir ({conflicts.length})
          </h4>
          <p className={MUTED_CLASS}>
            Mové o quitá el descanso, o vaciá lo programado de ese día en Programación.
          </p>
          <ul className={LIST_CLASS}>
            {conflicts.map((issue) => (
              <li key={issueKey(issue)}>
                <strong className="font-semibold">{issue.row.fullName}</strong> — {issue.message}
                {onModify !== undefined &&
                  issue.dates.map((date) => (
                    <button
                      key={date}
                      type="button"
                      onClick={() => onModify(issue.row, date)}
                      aria-label={`Modificar el descanso de ${issue.row.fullName} el ${formatOpsDayLabel(date)}`}
                      className={`ml-2 ${ACTION_CLASS}`}
                    >
                      Modificar el {formatOpsWeekday(date)}
                    </button>
                  ))}
              </li>
            ))}
          </ul>
        </div>
      )}

      {crowdedDays.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <h4 className={`${GROUP_TITLE_CLASS} text-[var(--neutral-700)]`}>
            Muchos descansan el mismo día ({crowdedDays.length})
          </h4>
          <ul className={LIST_CLASS}>
            {crowdedDays.map((day) => (
              <li key={day.date}>
                <strong className="font-semibold">{formatOpsDayLabel(day.date)}</strong> —{" "}
                {day.message}
                <button
                  type="button"
                  onClick={() => onSelectDate(day.date)}
                  aria-label={`Ver quiénes descansan el ${formatOpsDayLabel(day.date)}`}
                  className={`ml-2 ${ACTION_CLASS}`}
                >
                  Ver quiénes
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {withoutRest.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <h4 className={`${GROUP_TITLE_CLASS} text-[var(--neutral-700)]`}>
            Sin descanso en la semana ({withoutRest.length})
          </h4>
          <ul className={LIST_CLASS}>
            {withoutRest.map((issue) => (
              <li key={issueKey(issue)}>
                <strong className="font-semibold">{issue.row.fullName}</strong> — {issue.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Aparte de lo que se miró y salió bien: que falte un dato no es que no haya problemas. */}
      {unavailable.map((reason) => (
        <p key={reason} className={MUTED_CLASS}>
          Sin evaluar: {reason}
        </p>
      ))}
    </section>
  );
}
