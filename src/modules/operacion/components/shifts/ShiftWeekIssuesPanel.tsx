"use client";

import { Switch } from "@/components/ui/Switch";

import {
  shiftWeekIssuesLabel,
  type ShiftWeekIssue,
  type ShiftWeekIssues,
} from "../../utils/shiftWeekIssues";

/**
 * Las validaciones de la semana de turnos, agrupadas por severidad (T-040).
 *
 * **No valida nada**: recibe los hallazgos ya armados por `buildShiftWeekIssues` y los pinta. Las
 * reglas viven en `utils/shiftWeekIssues.ts`, que se prueba con valores.
 *
 * **La severidad se dice con palabras y no con color**: el título de cada grupo distingue lo que hay
 * que corregir de lo que solo hay que mirar, y el color queda como refuerzo. Mismo criterio que la
 * diferencia de horas de T-041, que escribe "de más" y "de menos" en vez de confiar en el matiz.
 *
 * **Las listas vacías no se muestran.** Un grupo "Hay que corregir (0)" ocupa lugar para decir que
 * no hay nada, y con las dos vacías lo que corresponde es una línea y no dos listas.
 */
interface ShiftWeekIssuesPanelProps {
  issues: ShiftWeekIssues;
  /** El filtro que recorta la matriz a las filas con hallazgos está puesto. */
  onlyWithIssues: boolean;
  onToggleOnlyWithIssues: () => void;
}

const MUTED_CLASS = "text-[12px] text-[var(--neutral-700)]";
const GROUP_TITLE_CLASS = "text-[12px] font-semibold uppercase tracking-[.1em]";

/**
 * Una lista de hallazgos: el agente en negrita y el problema al lado.
 *
 * El nombre va fuera del mensaje —y no dentro, al armarlo— para que la tabla y esta lista llamen al
 * agente igual: los dos lo toman de la misma fila de la matriz.
 */
function IssueList({ issues }: { issues: readonly ShiftWeekIssue[] }) {
  return (
    <ul className="flex flex-col gap-1">
      {issues.map((issue) => (
        <li key={`${issue.rule}-${issue.agentId}`} className="text-[12px] text-[var(--text)]">
          <strong className="font-semibold">{issue.agentName}</strong> — {issue.message}
        </li>
      ))}
    </ul>
  );
}

export function ShiftWeekIssuesPanel({
  issues,
  onlyWithIssues,
  onToggleOnlyWithIssues,
}: ShiftWeekIssuesPanelProps) {
  const { errors, warnings, unavailable, agentIds } = issues;

  return (
    <section className="panel flex flex-col gap-3 px-[18px] py-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-heading text-[13px] font-semibold uppercase tracking-[.04em]">
          Validaciones de la semana
        </h3>
        {/* El interruptor solo está en pie si hay a quién recortar: puesto sin hallazgos dejaría la
            tabla en cero filas y parecería que la semana no tiene agentes. */}
        <div className="flex items-center gap-2.5">
          <Switch
            checked={onlyWithIssues}
            label="Solo agentes con hallazgos"
            disabled={agentIds.length === 0}
            onChange={onToggleOnlyWithIssues}
          />
          <span className="text-[13px] text-[var(--neutral-700)]">
            Solo agentes con hallazgos
          </span>
        </div>
      </header>

      {/* `role="status"`: la línea pasa de una semana a otra sin que nadie la pida, y es el resumen
          de lo que el panel encontró. */}
      <p className={MUTED_CLASS} role="status">
        {shiftWeekIssuesLabel(issues)}
      </p>

      {errors.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <h4 className={`${GROUP_TITLE_CLASS} text-[var(--accent-800)]`}>
            Hay que corregir ({errors.length})
          </h4>
          <IssueList issues={errors} />
        </div>
      )}

      {warnings.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <h4 className={`${GROUP_TITLE_CLASS} text-[var(--neutral-700)]`}>
            Para revisar ({warnings.length})
          </h4>
          <p className={MUTED_CLASS}>
            Se puede programar la semana así: son decisiones de Planeación, no errores.
          </p>
          <IssueList issues={warnings} />
        </div>
      )}

      {/* Lo que no se pudo mirar se dice aparte de lo que se miró y salió bien: una semana sin
          hallazgos porque faltó un dato no es una semana sin problemas. */}
      {unavailable.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <h4 className={`${GROUP_TITLE_CLASS} text-[var(--neutral-700)]`}>
            Sin evaluar ({unavailable.length})
          </h4>
          <ul className="flex flex-col gap-1">
            {unavailable.map((reason) => (
              <li key={reason} className={MUTED_CLASS}>
                {reason}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
