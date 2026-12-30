"use client";

import { Fragment, memo, useMemo, type ReactNode } from "react";

import { cn } from "@/lib/utils/cn";
import { weekdayOf } from "@/lib/utils/week";

import { buildDayCells, type DayGridCell } from "../../engine/program";
import { buildSlots } from "../../engine/slots";
import { opsCellVisual, type OpsCellStyle } from "../../theme/cell";
import type { AbsenceStatus } from "../../types/absenceStatus";
import type { Activity } from "../../types/activity";
import type { Slot, SlotMinutes, TimeRange, Weekday } from "../../types/primitives";
import type { DayProgram, ProgramCellContent } from "../../types/program";
import { formatOpsDate, formatSlotLabel } from "../../utils/format";
import { fitsSlots, slotHourGroups, type ProgramGridRow } from "../../utils/programGrid";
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
 * **Las columnas son las franjas de la campaña** (T-051), agrupadas por hora. Cambiar el horario o el
 * intervalo en Campañas cambia las columnas; lo que ya estaba programado y no calza se marca.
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
  "sticky z-20 bg-[var(--accent-800)] px-2 text-[11px] font-semibold text-[var(--bg)]",
);
// Las dos filas del encabezado: la hora arriba y los minutos abajo. El `top` de la segunda es el alto
// de la primera, así que los dos son fijos.
const HOUR_HEAD = "top-0 h-[24px]";
const MINUTE_HEAD = "top-[24px] h-[20px] px-0 text-center font-normal tabular-nums";
// El corte de cada hora, más marcado: con cuatro columnas por hora es lo que deja ubicarse.
const HOUR_EDGE = "border-r-[var(--neutral-700)]";

/** El ancho de una franja: las cortas van más angostas para que entre más jornada en pantalla. */
function slotWidth(slotMinutes: SlotMinutes): number {
  if (slotMinutes < 30) return 26;
  return slotMinutes < 60 ? 36 : 52;
}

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

/** Si la franja empieza en punto. */
function isOnTheHour(slot: Slot): boolean {
  return slot.slot_start.endsWith(":00");
}

interface GridRowProps {
  row: ProgramGridRow;
  /** Las franjas que cierran una hora, por su inicio. */
  hourEdges: ReadonlySet<string>;
  range: TimeRange;
  slotMinutes: SlotMinutes;
  paint: (cell: DayGridCell) => CellPaint;
}

/** Las celdas de una fila. Memorizada aparte de las acciones, que son nuevas en cada render. */
const GridRowCells = memo(function GridRowCells({
  row,
  hourEdges,
  range,
  slotMinutes,
  paint,
}: GridRowProps) {
  const { day } = row;
  const fits = fitsSlots(day, range, slotMinutes);
  const width = slotWidth(slotMinutes);

  return (
    <>
      <td className={cn(PINNED_CELL, PINNED.weekday)}>{SHORT_WEEKDAY[weekdayOf(day.date)]}</td>
      <td className={cn(PINNED_CELL, PINNED.date, "tabular-nums")}>{formatOpsDate(day.date)}</td>
      <th
        scope="row"
        title={row.fullName}
        className={cn(PINNED_CELL, PINNED.agent, "text-left font-medium")}
      >
        <span className="flex items-center gap-1.5">
          <span className="truncate">{row.fullName}</span>
          {!fits && (
            <span
              title="Lo programado no calza con las franjas actuales de la campaña"
              className="shrink-0 border border-[var(--accent-800)] px-1 text-[10px] font-semibold text-[var(--accent-800)]"
            >
              No calza
            </span>
          )}
        </span>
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
            className={cn(
              CELL,
              "h-[26px] bg-[var(--ops-cell-bg)] p-0",
              hourEdges.has(cell.slot_start) && HOUR_EDGE,
            )}
            style={{ ...style, minWidth: width, width }}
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
  const hours = useMemo(() => slotHourGroups(slots), [slots]);
  const hourEdges = useMemo(
    () => new Set(hours.map((hour) => hour.slots[hour.slots.length - 1].slot_start)),
    [hours],
  );
  // Con una franja por hora la fila de los minutos diría "00" en todas.
  const hasMinutes = hours.some((hour) => hour.slots.length > 1 || !isOnTheHour(hour.slots[0]));
  const headRows = hasMinutes ? 2 : 1;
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
            <th scope="col" rowSpan={headRows} className={cn(HEAD, HOUR_HEAD, "z-30", PINNED.weekday)}>
              Día
            </th>
            <th scope="col" rowSpan={headRows} className={cn(HEAD, HOUR_HEAD, "z-30", PINNED.date)}>
              Fecha
            </th>
            <th scope="col" rowSpan={headRows} className={cn(HEAD, HOUR_HEAD, "z-30", PINNED.agent)}>
              Agente
            </th>
            {hours.map((hour) => (
              <th
                key={hour.label}
                scope={hasMinutes ? "colgroup" : "col"}
                colSpan={hour.slots.length}
                className={cn(HEAD, HOUR_HEAD, HOUR_EDGE, "px-1 text-center tabular-nums")}
              >
                {hour.label}
              </th>
            ))}
            <th
              scope="col"
              rowSpan={headRows}
              className={cn(HEAD, HOUR_HEAD, "whitespace-nowrap text-right")}
            >
              Horas del día
            </th>
            <th
              scope="col"
              rowSpan={headRows}
              className={cn(HEAD, HOUR_HEAD, "whitespace-nowrap text-right")}
            >
              Acumulado semanal
            </th>
            {renderActions !== undefined && (
              <th scope="col" rowSpan={headRows} className={cn(HEAD, HOUR_HEAD)}>
                Borrador
              </th>
            )}
          </tr>
          {hasMinutes && (
            <tr>
              {hours.map((hour) => (
                <Fragment key={hour.label}>
                  {hour.slots.map((slot) => (
                    <th
                      key={slot.slot_start}
                      scope="col"
                      aria-label={slot.slot_start}
                      className={cn(
                        HEAD,
                        MINUTE_HEAD,
                        hourEdges.has(slot.slot_start) && HOUR_EDGE,
                      )}
                    >
                      {slot.slot_start.slice(3)}
                    </th>
                  ))}
                </Fragment>
              ))}
            </tr>
          )}
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <GridRowCells
                row={row}
                hourEdges={hourEdges}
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
