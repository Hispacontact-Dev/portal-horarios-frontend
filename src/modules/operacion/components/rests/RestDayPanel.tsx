"use client";

import { cn } from "@/lib/utils/cn";

import type { IsoDate } from "../../types/primitives";
import { agentsLabel, agree, formatOpsDayLabel } from "../../utils/format";
import {
  restColumnLabel,
  restingOnDate,
  type RestMatrix,
  type RestMatrixRow,
} from "../../utils/restMatrix";

/**
 * Quién descansa un día: los nombres y el conteo, con los siete días a mano (T-046).
 *
 * Es la matriz leída por columna: con más de cien agentes, saber quiénes descansan el jueves
 * obligaba a recorrerla entera. **No pide nada**: sale de la misma matriz, así que las dos vistas no
 * pueden decir cosas distintas.
 *
 * Los días llevan su conteo en el botón, que es lo que deja comparar la semana sin entrar a cada uno.
 */
interface RestDayPanelProps {
  matrix: RestMatrix;
  /** El día que se mira. Es de quien lo abre porque el de arranque sale de la fecha del servidor. */
  date: IsoDate;
  onSelectDate: (date: IsoDate) => void;
  /** Pide mover o quitar un descanso. Sin esto la lista es de solo consulta. */
  onModify?: (row: RestMatrixRow, date: IsoDate) => void;
}

const MUTED_CLASS = "text-[12px] text-[var(--neutral-700)]";

export function RestDayPanel({ matrix, date, onSelectDate, onModify }: RestDayPanelProps) {
  const { rows, unknownAgents } = restingOnDate(matrix, date);
  const dayLabel = formatOpsDayLabel(date);

  return (
    <section
      aria-label="Quién descansa por día"
      className="flex flex-col gap-3 border border-[var(--divider)] px-4 py-3"
    >
      <div role="group" aria-label="Día de la semana" className="flex flex-wrap gap-1.5">
        {matrix.dates.map((day, index) => {
          const count = matrix.countByDate[index];
          return (
            <button
              key={day}
              type="button"
              aria-pressed={day === date}
              aria-label={`${formatOpsDayLabel(day)}: ${agentsLabel(count)}`}
              onClick={() => onSelectDate(day)}
              className={cn(
                "flex items-center gap-2 border px-3 py-1.5 text-[13px]",
                day === date
                  ? "border-[var(--accent)] bg-[var(--accent-100)] font-semibold text-[var(--accent-800)]"
                  : "border-[var(--divider)] text-[var(--text)] hover:bg-[var(--accent-100)]",
              )}
            >
              {restColumnLabel(day)}
              <span className="tabular-nums">{count}</span>
            </button>
          );
        })}
      </div>

      {/* `role="status"`: cambia al elegir otro día o al guardar un descanso. */}
      <p className="text-[13px] text-[var(--text)]" role="status">
        {rows.length === 0
          ? `Nadie descansa el ${dayLabel}.`
          : `El ${dayLabel} ${agree(rows.length, "descansa", "descansan")} ` +
            `${agentsLabel(rows.length)} de ${matrix.rows.length}.`}
      </p>

      {rows.length > 0 && (
        <ul className="grid max-h-[260px] grid-cols-1 gap-x-6 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((row) => (
            <li
              key={row.agentId}
              className="flex items-center justify-between gap-3 border-b border-[var(--divider)] py-1.5 text-[13px]"
            >
              <span className="min-w-0 truncate" title={row.fullName}>
                {row.fullName}
              </span>
              {onModify !== undefined && (
                <button
                  type="button"
                  onClick={() => onModify(row, date)}
                  aria-label={`Modificar el descanso de ${row.fullName} el ${dayLabel}`}
                  className="shrink-0 text-[12px] font-medium text-[var(--accent-700)] hover:underline"
                >
                  Modificar
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {/* Sin nombre porque el maestro que se lee es el de los activos: se cuentan para que la lista no
          parezca completa cuando falta alguien. */}
      {unknownAgents > 0 && (
        <p className={MUTED_CLASS}>
          {`Además ${agree(unknownAgents, "figura", "figuran")} ${agentsLabel(unknownAgents)} que ya no ` +
            `${agree(unknownAgents, "está activo", "están activos")} en la campaña.`}
        </p>
      )}
    </section>
  );
}
