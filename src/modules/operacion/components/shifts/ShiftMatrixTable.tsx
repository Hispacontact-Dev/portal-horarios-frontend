"use client";

import { useRef } from "react";

import { cn } from "@/lib/utils/cn";

import { useGridSelection } from "../../hooks/useGridSelection";
import { opsCellVisual } from "../../theme/cell";
import type { IsoDate } from "../../types/primitives";
import { formatOpsDayLabel } from "../../utils/format";
import { selectionBounds, type GridSelection } from "../../utils/gridSelection";
import { restColumnLabel } from "../../utils/restMatrix";
import { formatHoursDifference, type AgentHoursSummary } from "../../utils/shiftHoursSummary";
import type { ShiftMatrix, ShiftMatrixCell, ShiftMatrixRow } from "../../utils/shiftMatrix";

/**
 * La matriz semanal de turnos, fila por agente y columna por día (T-038).
 *
 * **Se marca y se asigna**, igual que la grilla de Programación: arrastrando se eligen agentes y días,
 * el nombre marca la semana entera del agente y el encabezado, el día de todos los que se ven.
 *
 * **Se desplaza por dentro**, con los días y los nombres quietos.
 *
 * **No pide ni escribe nada**: recibe la matriz ya cruzada y avisa qué se marcó.
 */
interface ShiftMatrixTableProps {
  dates: readonly IsoDate[];
  /** Las filas a mostrar: las de la matriz, filtradas. */
  rows: ShiftMatrix["rows"];
  /** El resumen de horas de cada agente (T-041). Sin entrada, o sin contrato, va un guion. */
  summaries: Record<string, AgentHoursSummary>;
  /** Las jornadas fuera del horario de la campaña, por agente, con el motivo. */
  outside: ReadonlyMap<string, string>;
  selection: GridSelection | null;
  /** Sin esto la matriz es de solo consulta. */
  onSelect?: (selection: GridSelection | null) => void;
  /** Suprimir sobre lo marcado. */
  onErase?: () => void;
}

const CELL = "border-b border-r border-[var(--divider)]";
const HEAD = cn(
  CELL,
  "sticky top-0 h-[34px] bg-[var(--accent-800)] text-[12px] font-semibold text-[var(--bg)]",
);
const AGENT_WIDTH = 210;
const HOURS_WIDTH = 78;
const MIN_DAY_WIDTH = 88;

// La misma marca que la grilla de Programación.
const SELECTED_CELL = {
  boxShadow: "inset 0 0 0 2px var(--accent-800), inset 0 0 0 3px var(--bg)",
};
const BLOCKED_STYLE = opsCellVisual({ kind: "blocked" }).style;

function cellLabel(cell: ShiftMatrixCell): string {
  if (cell.kind === "rest") return "Descansa";
  if (cell.shift === null) return "Sin turno";
  return `${cell.shift.start}–${cell.shift.end}`;
}

export function ShiftMatrixTable({
  dates,
  rows,
  summaries,
  outside,
  selection,
  onSelect,
  onErase,
}: ShiftMatrixTableProps) {
  const regionRef = useRef<HTMLDivElement>(null);
  const grid = useGridSelection({
    regionRef,
    rowCount: rows.length,
    slotCount: dates.length,
    selection,
    onSelect,
    onErase,
  });
  const bounds = selection === null ? null : selectionBounds(selection);

  return (
    <div
      ref={regionRef}
      role="region"
      aria-label="Turnos de la semana"
      tabIndex={0}
      onKeyDown={grid.onKeyDown}
      className="relative isolate min-h-[180px] overflow-auto border-l border-t border-[var(--divider)]"
    >
      <table
        className="w-full table-fixed border-separate border-spacing-0 text-left"
        style={{ minWidth: AGENT_WIDTH + MIN_DAY_WIDTH * dates.length + HOURS_WIDTH * 3 }}
      >
        <colgroup>
          <col style={{ width: AGENT_WIDTH }} />
          {dates.map((date) => (
            <col key={date} />
          ))}
          <col style={{ width: HOURS_WIDTH }} />
          <col style={{ width: HOURS_WIDTH }} />
          <col style={{ width: HOURS_WIDTH }} />
        </colgroup>
        <thead>
          <tr>
            <th scope="col" className={cn(HEAD, "left-0 z-30 px-2")}>
              Agente
            </th>
            {dates.map((date, index) => (
              <th key={date} scope="col" className={cn(HEAD, "z-20")}>
                {onSelect === undefined ? (
                  <span className="px-2">{restColumnLabel(date)}</span>
                ) : (
                  <button
                    type="button"
                    title="Marcar ese día a todos los que se ven"
                    onClick={() =>
                      onSelect({
                        anchor: { row: 0, slot: index },
                        focus: { row: rows.length - 1, slot: index },
                      })
                    }
                    className="h-full w-full px-2 text-left hover:underline"
                  >
                    {restColumnLabel(date)}
                  </button>
                )}
              </th>
            ))}
            <th
              scope="col"
              title="De la jornada asignada, de entrada a salida: no descuenta break ni almuerzo"
              className={cn(HEAD, "z-20 px-2 text-right")}
            >
              Horas
            </th>
            <th
              scope="col"
              title="Horas contratadas por semana"
              className={cn(HEAD, "z-20 px-2 text-right")}
            >
              Contrato
            </th>
            <th scope="col" className={cn(HEAD, "z-20 px-2 text-right")}>
              Diferencia
            </th>
          </tr>
        </thead>
        <tbody
          onMouseDown={grid.onMouseDown}
          onMouseOver={grid.onMouseOver}
          className={onSelect === undefined ? undefined : "[&_[data-slot]]:cursor-cell"}
        >
          {rows.map((row, index) => {
            const isInside =
              bounds !== null && index >= bounds.firstRow && index <= bounds.lastRow;
            const warning = outside.get(row.agentId);
            return (
              <tr key={row.agentId} data-row={index}>
                <th
                  scope="row"
                  title={row.fullName}
                  className={cn(
                    CELL,
                    "sticky left-0 z-10 bg-[var(--bg)] px-2 text-[13px] font-medium",
                  )}
                >
                  <span className="flex items-center gap-1.5">
                    {onSelect === undefined ? (
                      <span className="truncate">{row.fullName}</span>
                    ) : (
                      <button
                        type="button"
                        title={`Marcar la semana de ${row.fullName}`}
                        onClick={() =>
                          onSelect({
                            anchor: { row: index, slot: 0 },
                            focus: { row: index, slot: dates.length - 1 },
                          })
                        }
                        className="truncate text-left hover:underline"
                      >
                        {row.fullName}
                      </button>
                    )}
                    {warning !== undefined && (
                      <span
                        role="img"
                        aria-label={warning}
                        title={warning}
                        className="shrink-0 bg-[var(--accent-800)] px-1 text-[11px] font-semibold text-[var(--bg)]"
                      >
                        !
                      </span>
                    )}
                  </span>
                </th>
                {row.cells.map((cell, slot) => {
                  const isSelected =
                    isInside && slot >= bounds.firstSlot && slot <= bounds.lastSlot;
                  const label = cellLabel(cell);
                  return (
                    <td
                      key={cell.date}
                      data-slot={slot}
                      aria-label={`${formatOpsDayLabel(cell.date)}: ${label}${isSelected ? " · marcada" : ""}`}
                      className={cn(
                        CELL,
                        "h-[30px] scroll-ml-[210px] scroll-mt-[36px] truncate px-2 text-[12px] tabular-nums",
                        cell.kind === "none" && "bg-[var(--ops-cell-bg)] text-[var(--accent-800)]",
                        cell.kind === "rest" && "bg-[var(--accent-200)] text-[var(--accent-800)]",
                      )}
                      style={{
                        ...(cell.kind === "none" ? BLOCKED_STYLE : null),
                        ...(isSelected ? SELECTED_CELL : null),
                      }}
                    >
                      {label}
                    </td>
                  );
                })}
                <HoursCells summary={summaries[row.agentId]} row={row} />
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const HOURS_CELL = cn(CELL, "px-2 text-right text-[12px] tabular-nums");

/** Horas asignadas, contratadas y la diferencia. Lo que no se conoce va con un guion. */
function HoursCells({
  summary,
  row,
}: {
  summary: AgentHoursSummary | undefined;
  row: ShiftMatrixRow;
}) {
  const difference = summary?.difference ?? null;
  const isOff = summary?.kind === "excess" || summary?.kind === "deficit";
  return (
    <>
      <td className={HOURS_CELL}>{summary === undefined ? "—" : summary.scheduledHours.toFixed(1)}</td>
      <td className={HOURS_CELL}>
        {summary === undefined || summary.contractedHours === null
          ? "—"
          : summary.contractedHours.toFixed(1)}
      </td>
      <td
        title={
          isOff
            ? `${row.fullName}: ${summary.kind === "excess" ? "horas de más" : "horas de menos"}`
            : undefined
        }
        className={cn(HOURS_CELL, isOff && "font-semibold text-[var(--accent-800)]")}
      >
        {difference === null ? "—" : isOff ? formatHoursDifference(difference) : "Al día"}
      </td>
    </>
  );
}
