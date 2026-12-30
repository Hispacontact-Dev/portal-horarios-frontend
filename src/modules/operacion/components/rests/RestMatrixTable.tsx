"use client";

import { cn } from "@/lib/utils/cn";

import { opsCellVisual } from "../../theme/cell";
import type { IsoDate } from "../../types/primitives";
import { formatOpsDayLabel } from "../../utils/format";
import {
  restCellBlock,
  restColumnLabel,
  restKey,
  type RestMatrix,
  type RestMatrixCell,
  type RestMatrixRow,
} from "../../utils/restMatrix";

/**
 * La matriz semanal de descansos, fila por agente y columna por día (T-042).
 *
 * **Se asigna con un clic**: el estado con el que se registra se elige una vez, arriba, y no en cada
 * celda. Tocar un descanso pide moverlo o quitarlo.
 *
 * **Se desplaza por dentro**, con los días y los nombres quietos: el conteo de cada día está en su
 * encabezado y se mira mientras se reparte.
 *
 * **No pide ni decide nada**: recibe las filas ya filtradas y avisa qué celda se tocó.
 */
interface RestMatrixTableProps {
  matrix: RestMatrix;
  /** Las filas a mostrar: las de la matriz, filtradas. */
  rows: readonly RestMatrixRow[];
  /** El nombre de un estado del catálogo, o `null` si no está. */
  statusName: (statusId: string | null) => string | null;
  /** Los agente-día que se están guardando, con el estado elegido. */
  pending: ReadonlyMap<string, string>;
  /** Los días en los que descansan demasiados, con el aviso escrito. */
  crowded: ReadonlyMap<IsoDate, string>;
  /** Los descansos que chocan con lo programado, por agente-día, con el motivo. */
  conflicts: ReadonlyMap<string, string>;
  /** El día por el que se está filtrando, o `null`. */
  filterDate: IsoDate | null;
  onFilterDate: (date: IsoDate) => void;
  selectedIds: ReadonlySet<string>;
  /** Marcar agentes para asignarles el día a todos juntos. Sin esto no hay casillas. */
  onToggleRows?: (agentIds: readonly string[], isSelected: boolean) => void;
  /** Tocar un día libre. Sin esto la tabla es de solo consulta. */
  onPick?: (row: RestMatrixRow, date: IsoDate, anchor: DOMRect) => void;
  /** Tocar un descanso. */
  onModify?: (row: RestMatrixRow, date: IsoDate) => void;
}

const CELL = "border-b border-r border-[var(--divider)]";
const HEAD = cn(
  CELL,
  "sticky top-0 h-[42px] bg-[var(--accent-800)] text-[12px] font-semibold text-[var(--bg)]",
);
const CHECK_WIDTH = 34;
const AGENT_WIDTH = 200;
const COUNT_WIDTH = 78;
const MIN_DAY_WIDTH = 84;

export function RestMatrixTable({
  matrix,
  rows,
  statusName,
  pending,
  crowded,
  conflicts,
  filterDate,
  onFilterDate,
  selectedIds,
  onToggleRows,
  onPick,
  onModify,
}: RestMatrixTableProps) {
  const agentLeft = onToggleRows === undefined ? 0 : CHECK_WIDTH;
  const allSelected = rows.length > 0 && rows.every((row) => selectedIds.has(row.agentId));

  return (
    <div
      role="region"
      aria-label="Descansos de la semana"
      tabIndex={0}
      className="relative isolate min-h-[180px] overflow-auto border-l border-t border-[var(--divider)]"
    >
      <table
        className="w-full table-fixed border-separate border-spacing-0 text-left"
        style={{ minWidth: agentLeft + AGENT_WIDTH + MIN_DAY_WIDTH * 7 + COUNT_WIDTH }}
      >
        <colgroup>
          {onToggleRows !== undefined && <col style={{ width: CHECK_WIDTH }} />}
          <col style={{ width: AGENT_WIDTH }} />
          {matrix.dates.map((date) => (
            <col key={date} />
          ))}
          <col style={{ width: COUNT_WIDTH }} />
        </colgroup>
        <thead>
          <tr>
            {onToggleRows !== undefined && (
              <th scope="col" className={cn(HEAD, "left-0 z-30 text-center")}>
                <input
                  type="checkbox"
                  checked={allSelected}
                  aria-label="Marcar a todos los que se ven"
                  onChange={() =>
                    onToggleRows(
                      rows.map((row) => row.agentId),
                      !allSelected,
                    )
                  }
                  className="h-3.5 w-3.5 align-middle accent-[var(--accent-400)]"
                />
              </th>
            )}
            <th scope="col" className={cn(HEAD, "z-30 px-2")} style={{ left: agentLeft }}>
              Agente
            </th>
            {matrix.dates.map((date, index) => {
              const count = matrix.countByDate[index] ?? 0;
              const warning = crowded.get(date);
              return (
                <th key={date} scope="col" className={cn(HEAD, "z-20")}>
                  <button
                    type="button"
                    aria-pressed={filterDate === date}
                    title={warning ?? "Ver solo a los que descansan ese día"}
                    onClick={() => onFilterDate(date)}
                    className={cn(
                      "h-full w-full px-2 text-left leading-tight hover:underline",
                      filterDate === date && "bg-[var(--accent)]",
                    )}
                  >
                    {restColumnLabel(date)}
                    <span className="block text-[11px] font-normal tabular-nums">
                      {count} {count === 1 ? "descansa" : "descansan"}
                      {warning !== undefined && (
                        <span className="ml-1 bg-[var(--bg)] px-1 font-semibold text-[var(--accent-800)]">
                          muchos
                        </span>
                      )}
                    </span>
                  </button>
                </th>
              );
            })}
            <th scope="col" className={cn(HEAD, "z-20 px-2 text-right leading-tight")}>
              Descansos
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const isSelected = selectedIds.has(row.agentId);
            const pinned = cn(
              CELL,
              "sticky z-10 text-[13px]",
              isSelected ? "bg-[var(--accent-100)]" : "bg-[var(--bg)]",
            );
            return (
              <tr key={row.agentId}>
                {onToggleRows !== undefined && (
                  <td className={cn(pinned, "left-0 text-center")}>
                    <input
                      type="checkbox"
                      checked={isSelected}
                      aria-label={`Marcar a ${row.fullName}`}
                      onChange={() => onToggleRows([row.agentId], !isSelected)}
                      className="h-3.5 w-3.5 align-middle accent-[var(--accent-700)]"
                    />
                  </td>
                )}
                <th
                  scope="row"
                  title={row.fullName}
                  className={cn(pinned, "truncate px-2 font-medium")}
                  style={{ left: agentLeft }}
                >
                  {row.fullName}
                </th>
                {row.cells.map((cell) => (
                  <td key={cell.date} className={cn(CELL, "h-[30px] p-0 text-[12px]")}>
                    <RestCell
                      row={row}
                      cell={cell}
                      pendingName={
                        pending.has(restKey(row.agentId, cell.date))
                          ? (statusName(pending.get(restKey(row.agentId, cell.date)) ?? null) ??
                            "Descansa")
                          : null
                      }
                      restName={statusName(cell.statusId) ?? "Descansa"}
                      conflict={conflicts.get(restKey(row.agentId, cell.date)) ?? null}
                      {...(onPick === undefined ? {} : { onPick })}
                      {...(onModify === undefined ? {} : { onModify })}
                    />
                  </td>
                ))}
                <td
                  className={cn(
                    CELL,
                    "px-2 text-right text-[13px] tabular-nums",
                    row.restCount === 0 && "font-semibold text-[var(--accent-800)]",
                  )}
                >
                  {row.restCount}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

interface RestCellProps {
  row: RestMatrixRow;
  cell: RestMatrixCell;
  /** El estado que se está guardando ahí, o `null` si no se está guardando nada. */
  pendingName: string | null;
  restName: string;
  conflict: string | null;
  onPick?: (row: RestMatrixRow, date: IsoDate, anchor: DOMRect) => void;
  onModify?: (row: RestMatrixRow, date: IsoDate) => void;
}

const REST_CLASS =
  "flex h-full w-full items-center gap-1 bg-[var(--accent-200)] px-1.5 text-[11px] font-medium text-[var(--accent-800)]";

function RestCell({ row, cell, pendingName, restName, conflict, onPick, onModify }: RestCellProps) {
  const dayLabel = formatOpsDayLabel(cell.date);

  if (pendingName !== null && !cell.resting) {
    return (
      <span className={cn(REST_CLASS, "opacity-60")} title="Guardando…">
        <span className="truncate">{pendingName}</span>
      </span>
    );
  }

  if (cell.resting) {
    const content = (
      <>
        {conflict !== null && (
          <span
            aria-hidden="true"
            className="shrink-0 bg-[var(--accent-800)] px-1 font-semibold text-[var(--bg)]"
          >
            !
          </span>
        )}
        <span className="truncate">{restName}</span>
      </>
    );
    if (onModify === undefined) {
      return (
        <span className={REST_CLASS} title={conflict ?? restName}>
          {content}
        </span>
      );
    }
    return (
      <button
        type="button"
        onClick={() => onModify(row, cell.date)}
        title={conflict ?? "Mover o quitar"}
        aria-label={`${restName} de ${row.fullName} el ${dayLabel}. Mover o quitar.${conflict === null ? "" : ` ${conflict}`}`}
        className={cn(REST_CLASS, "text-left hover:underline")}
      >
        {content}
      </button>
    );
  }

  const block = restCellBlock(cell);
  if (block !== null || onPick === undefined) {
    return (
      <span
        title={block ?? undefined}
        className="block h-full w-full bg-[var(--ops-cell-bg)]"
        // Las mismas rayas que "fuera de turno" en la grilla de Programación: ahí no hay de qué
        // descansar.
        style={cell.hasShift === false ? opsCellVisual({ kind: "blocked" }).style : undefined}
      >
        <span className="sr-only">{block ?? "Trabaja"}</span>
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={(event) => onPick(row, cell.date, event.currentTarget.getBoundingClientRect())}
      aria-label={`Asignar descanso a ${row.fullName} el ${dayLabel}`}
      className="group h-full w-full px-2 text-left text-[var(--accent-700)] hover:bg-[var(--accent-100)]"
    >
      <span aria-hidden="true" className="opacity-0 group-hover:opacity-100 group-focus:opacity-100">
        + Descanso
      </span>
    </button>
  );
}
