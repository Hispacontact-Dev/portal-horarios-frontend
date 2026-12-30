"use client";

import { memo, useMemo, type ReactNode } from "react";

import { cn } from "@/lib/utils/cn";
import { weekdayOf } from "@/lib/utils/week";

import { buildDayCells, type DayGridCell } from "../../engine/program";
import { buildSlots } from "../../engine/slots";
import { opsCellVisual, type OpsCellStyle } from "../../theme/cell";
import type { AbsenceStatus } from "../../types/absenceStatus";
import type { Activity } from "../../types/activity";
import type { SlotMinutes, TimeRange, Weekday } from "../../types/primitives";
import type { DayProgram, ProgramCellContent } from "../../types/program";
import { formatOpsDate, formatSlotLabel } from "../../utils/format";
import type { ProgramGridRow } from "../../utils/programGrid";
import { resolveCellLabel } from "../shared/ActivityChip";

/**
 * La grilla de programación: agentes en filas y franjas en columnas (T-050, brief §8).
 *
 * Reproduce la distribución de la herramienta de Planeación: día, fecha y agente a la izquierda, las
 * franjas en el medio y las horas del día con el acumulado semanal al final.
 *
 * **Se desplaza por dentro**, con el encabezado y las tres primeras columnas quietas: con veintisiete
 * franjas y más de cien agentes, sin eso no se sabe de quién ni de qué hora es la celda.
 *
 * **No pide ni edita nada.** Recibe las filas ya armadas por `programGridRows`. La selección es T-056
 * y la virtualización T-055.
 */
interface ProgramGridProps {
  rows: readonly ProgramGridRow[];
  /** El horario operativo y el tamaño de franja de la campaña: de ahí salen las columnas. */
  range: TimeRange;
  slotMinutes: SlotMinutes;
  activities: readonly Activity[];
  statuses: readonly AbsenceStatus[];
  /** Lo que va en una última columna por fila. Sin esto la columna no existe. */
  renderActions?: (day: DayProgram) => ReactNode;
}

const SHORT_WEEKDAY: Record<Weekday, string> = {
  monday: "Lun",
  tuesday: "Mar",
  wednesday: "Mié",
  thursday: "Jue",
  friday: "Vie",
  saturday: "Sáb",
  sunday: "Dom",
};

// Los bordes van en cada celda y no colapsados: con `border-collapse` el borde es de la tabla, y las
// columnas quietas lo pierden al desplazarse.
const CELL = "border-b border-r border-[var(--divider)]";
const HEAD = cn(
  CELL,
  "sticky top-0 z-20 h-[34px] bg-[var(--accent-800)] px-2 text-[11px] font-semibold text-[var(--bg)]",
);

// Las tres columnas quietas. El `left` de cada una es la suma de los anchos anteriores, así que el
// ancho no puede depender del contenido.
const PINNED = {
  weekday: "left-0 w-[52px] min-w-[52px]",
  date: "left-[52px] w-[88px] min-w-[88px]",
  agent: "left-[140px] w-[190px] min-w-[190px] max-w-[190px]",
};
const PINNED_CELL = cn(CELL, "sticky z-10 bg-[var(--bg)] px-2 text-[12px]");
const HOURS_CELL = cn(CELL, "px-2 text-right text-[12px] tabular-nums");

/** Cómo se pinta y qué dice una celda. */
interface CellPaint {
  label: string;
  style: OpsCellStyle;
}

// Las dos celdas sin contenido son siempre iguales: se resuelven una vez.
const EMPTY_PAINT: CellPaint = {
  label: "Sin programar",
  style: opsCellVisual({ kind: "empty" }).style,
};
const BLOCKED_PAINT: CellPaint = {
  label: "Fuera de turno",
  style: opsCellVisual({ kind: "blocked" }).style,
};

/**
 * Resuelve cada contenido contra los catálogos una sola vez.
 *
 * Hay miles de celdas y una docena de contenidos distintos: buscar la actividad y calcular el
 * contraste celda por celda sería repetir la misma cuenta.
 */
function createPainter(activities: readonly Activity[], statuses: readonly AbsenceStatus[]) {
  const known = new Map<string, CellPaint>();

  function paintContent(content: ProgramCellContent): CellPaint {
    const key =
      content.kind === "activity" ? `act:${content.activity_id}` : `abs:${content.status_id}`;
    const found = known.get(key);
    if (found !== undefined) return found;

    const { name, visual } = resolveCellLabel(content, activities, statuses);
    const paint: CellPaint = { label: name, style: visual.style };
    known.set(key, paint);
    return paint;
  }

  return (cell: DayGridCell): CellPaint => {
    if (cell.content !== null) return paintContent(cell.content);
    return cell.blocked ? BLOCKED_PAINT : EMPTY_PAINT;
  };
}

interface GridRowProps {
  row: ProgramGridRow;
  range: TimeRange;
  slotMinutes: SlotMinutes;
  paint: (cell: DayGridCell) => CellPaint;
}

/** Las celdas de una fila. Memorizada aparte de las acciones, que son nuevas en cada render. */
const GridRowCells = memo(function GridRowCells({ row, range, slotMinutes, paint }: GridRowProps) {
  const { day } = row;

  return (
    <>
      <td className={cn(PINNED_CELL, PINNED.weekday)}>{SHORT_WEEKDAY[weekdayOf(day.date)]}</td>
      <td className={cn(PINNED_CELL, PINNED.date, "tabular-nums")}>{formatOpsDate(day.date)}</td>
      <th
        scope="row"
        title={row.fullName}
        className={cn(PINNED_CELL, PINNED.agent, "truncate text-left font-medium")}
      >
        {row.fullName}
      </th>

      {buildDayCells(day, range, slotMinutes).map((cell, index) => {
        const { label, style } = paint(cell);
        const description = `${formatSlotLabel(cell)} · ${label}`;
        return (
          <td
            key={cell.slot_start}
            // La celda no lleva texto a la vista: a este ancho el nombre no entra, y lo que se lee
            // de un vistazo es el color. Qué es cada color lo dice la leyenda, y a un lector de
            // pantalla se lo dice la etiqueta.
            title={description}
            aria-label={description}
            className={cn(CELL, "h-[26px] w-[44px] min-w-[44px] bg-[var(--ops-cell-bg)] p-0")}
            style={style}
          >
            {/* La excepción es el descanso: ocupa la fila entera, así que su nombre sí entra —se
                apoya sobre las celdas de al lado, que son iguales— y sin él se confunde con un
                break, que lleva el mismo gris. */}
            {day.is_rest && index === 0 && (
              <span aria-hidden="true" className="block w-0 whitespace-nowrap pl-2 text-[11px]">
                {cell.content === null ? "Descanso" : label}
              </span>
            )}
          </td>
        );
      })}

      <td className={HOURS_CELL}>{row.dayHours.toFixed(1)}</td>
      <td className={cn(HOURS_CELL, "font-semibold")}>{row.weekHours.toFixed(1)}</td>
    </>
  );
});

export function ProgramGrid({
  rows,
  range,
  slotMinutes,
  activities,
  statuses,
  renderActions,
}: ProgramGridProps) {
  // Por sus valores y no por el objeto: quien lo pasa puede armarlo en cada render, y una identidad
  // nueva volvería a pintar todas las filas.
  const { start, end } = range;
  const stableRange = useMemo<TimeRange>(() => ({ start, end }), [start, end]);
  const slots = useMemo(() => buildSlots(stableRange, slotMinutes), [stableRange, slotMinutes]);
  const paint = useMemo(() => createPainter(activities, statuses), [activities, statuses]);

  return (
    // Con foco propio para poder desplazarla con el teclado. `isolate` encierra los `z-index` de las
    // columnas quietas: sin él se le montarían encima a un diálogo.
    <div
      role="region"
      aria-label="Grilla de programación"
      tabIndex={0}
      className="isolate max-h-[70vh] overflow-auto border-l border-t border-[var(--divider)]"
    >
      <table className="w-max border-separate border-spacing-0 text-left">
        <thead>
          <tr>
            <th scope="col" className={cn(HEAD, "z-30", PINNED.weekday)}>
              Día
            </th>
            <th scope="col" className={cn(HEAD, "z-30", PINNED.date)}>
              Fecha
            </th>
            <th scope="col" className={cn(HEAD, "z-30", PINNED.agent)}>
              Agente
            </th>
            {slots.map((slot) => (
              <th
                key={slot.slot_start}
                scope="col"
                className={cn(HEAD, "px-0 text-center font-medium tabular-nums")}
              >
                {slot.slot_start}
              </th>
            ))}
            <th scope="col" className={cn(HEAD, "whitespace-nowrap text-right")}>
              Horas del día
            </th>
            <th scope="col" className={cn(HEAD, "whitespace-nowrap text-right")}>
              Acumulado semanal
            </th>
            {renderActions !== undefined && (
              <th scope="col" className={HEAD}>
                Borrador
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <GridRowCells
                row={row}
                range={stableRange}
                slotMinutes={slotMinutes}
                paint={paint}
              />
              {renderActions !== undefined && (
                <td className={cn(CELL, "whitespace-nowrap px-2")}>{renderActions(row.day)}</td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
