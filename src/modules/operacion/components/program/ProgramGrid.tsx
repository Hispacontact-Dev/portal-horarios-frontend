"use client";

import {
  Fragment,
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from "react";

import { cn } from "@/lib/utils/cn";
import { weekdayOf } from "@/lib/utils/week";

import { buildDayCells, type DayGridCell } from "../../engine/program";
import { dayKey } from "../../engine/draft";
import { buildSlots } from "../../engine/slots";
import { opsCellVisual, type OpsCellStyle } from "../../theme/cell";
import type { AbsenceStatus } from "../../types/absenceStatus";
import type { Activity } from "../../types/activity";
import type { CoverageCountsByHour, CoverageTable } from "../../types/coverage";
import type { Slot, SlotMinutes, TimeRange, Weekday } from "../../types/primitives";
import type { DayProgram, ProgramCellContent } from "../../types/program";
import { formatOpsDate, formatSlotLabel } from "../../utils/format";
import {
  moveSelection,
  selectionBounds,
  type GridCellPosition,
  type GridSelection,
} from "../../utils/gridSelection";
import {
  fitsSlots,
  slotHourGroups,
  type ProgramGridRow,
  type SlotHourGroup,
} from "../../utils/programGrid";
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
 * **La cobertura va al pie, debajo de su hora**: es la consecuencia de lo que se programa arriba y se
 * mira a la vez.
 *
 * **No pide ni edita nada.** Recibe las filas ya armadas por `programGridRows` y avisa qué se marcó;
 * qué hacer con lo marcado es de la vista. La virtualización es T-055.
 */
interface ProgramGridProps {
  rows: readonly ProgramGridRow[];
  /** El horario operativo y el tamaño de franja de la campaña: de ahí salen las columnas. */
  range: TimeRange;
  slotMinutes: SlotMinutes;
  activities: readonly Activity[];
  statuses: readonly AbsenceStatus[];
  /** Con un solo día en pantalla, el día y la fecha son iguales en todas las filas y sobran. */
  showsDate: boolean;
  /** Los agente-día con cambios sin guardar. */
  dirtyKeys: ReadonlySet<string>;
  /** La cobertura del día, o `null` si no hay un solo día del cual contarla. */
  coverage: CoverageTable | null;
  selection: GridSelection | null;
  /** Sin esto las franjas no se marcan: es la grilla de quien solo consulta. */
  onSelect?: (selection: GridSelection | null) => void;
  /** Suprimir sobre lo marcado. */
  onErase?: () => void;
  /** El botón de acciones de una fila. Sin esto no existe. */
  onOpenActions?: (day: DayProgram, anchor: DOMRect) => void;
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

/**
 * El ancho mínimo de una franja. De ahí para arriba se reparten el ancho de la pantalla: una jornada
 * de franjas de 30 minutos entra entera sin desplazarse hacia el costado.
 */
function minSlotWidth(slotMinutes: SlotMinutes): number {
  if (slotMinutes < 30) return 20;
  return slotMinutes < 60 ? 26 : 44;
}

// Los anchos fijos. El `left` de cada columna quieta es la suma de los anteriores.
const DAY_WIDTH = 46;
const DATE_WIDTH = 84;
const AGENT_WIDTH = 184;
const HOURS_WIDTH = 56;

const PINNED_CELL = cn(CELL, "sticky z-10 bg-[var(--bg)] px-2 text-[12px]");
const HOURS_CELL = cn(CELL, "px-2 text-right text-[12px] tabular-nums");

// El pie va pegado abajo, y con el detalle abierto son varias filas: cada una se apoya en la de abajo.
const FOOT_HEIGHT = 24;
const FOOT_CELL = cn(CELL, "sticky z-20 h-[24px] bg-[var(--bg)] px-1 text-[12px] tabular-nums");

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

// La marca va hacia adentro, para no comerse la celda vecina, y con las dos tintas del tema: una sola
// se perdería sobre las actividades de un color parecido.
const SELECTED_CELL = {
  boxShadow: "inset 0 0 0 2px var(--accent-800), inset 0 0 0 3px var(--bg)",
};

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
  index: number;
  showsDate: boolean;
  isDirty: boolean;
  /** Las franjas marcadas de esta fila, las dos inclusive, o `NONE` si no hay. */
  selectedFrom: number;
  selectedTo: number;
  onOpenActions: ((day: DayProgram, anchor: DOMRect) => void) | undefined;
}

const NONE = -1;

/** Una fila. Memorizada: marcar o editar un día vuelve a pintar esa fila y no las cien. */
const GridRow = memo(function GridRow({
  row,
  hourEdges,
  range,
  slotMinutes,
  paint,
  index,
  showsDate,
  isDirty,
  selectedFrom,
  selectedTo,
  onOpenActions,
}: GridRowProps) {
  const { day } = row;
  const fits = fitsSlots(day, range, slotMinutes);

  return (
    <tr data-row={index}>
      {showsDate && (
        <>
          <td className={PINNED_CELL} style={{ left: 0 }}>
            {SHORT_WEEKDAY[weekdayOf(day.date)]}
          </td>
          <td className={cn(PINNED_CELL, "tabular-nums")} style={{ left: DAY_WIDTH }}>
            {formatOpsDate(day.date)}
          </td>
        </>
      )}
      <th
        scope="row"
        title={row.fullName}
        className={cn(PINNED_CELL, "text-left font-medium")}
        style={{ left: showsDate ? DAY_WIDTH + DATE_WIDTH : 0 }}
      >
        <span className="flex items-center gap-1.5">
          {isDirty && (
            <span
              role="img"
              aria-label="Sin guardar"
              title="Sin guardar"
              className="h-[7px] w-[7px] shrink-0 rounded-full bg-[var(--accent)]"
            />
          )}
          <span className="flex-1 truncate">{row.fullName}</span>
          {!fits && (
            <span
              title="Lo programado no calza con las franjas actuales de la campaña"
              className="shrink-0 border border-[var(--accent-800)] px-1 text-[10px] font-semibold text-[var(--accent-800)]"
            >
              No calza
            </span>
          )}
          {onOpenActions !== undefined && (
            <button
              type="button"
              aria-label={`Acciones de ${row.fullName}`}
              onClick={(event) => onOpenActions(day, event.currentTarget.getBoundingClientRect())}
              className="-mr-1 h-[22px] w-[20px] shrink-0 text-[var(--accent-700)] hover:bg-[var(--accent-100)]"
            >
              ⋮
            </button>
          )}
        </span>
      </th>

      {buildDayCells(day, range, slotMinutes).map((cell, slot) => {
        const { label, style } = paint(cell);
        const description = `${formatSlotLabel(cell)} · ${label}`;
        const isSelected = slot >= selectedFrom && slot <= selectedTo;
        return (
          <td
            key={cell.slot_start}
            // La celda no lleva texto a la vista: a este ancho el nombre no entra, y lo que se lee
            // de un vistazo es el color. Qué es cada color lo dice la leyenda, y a un lector de
            // pantalla se lo dice la etiqueta.
            title={description}
            aria-label={isSelected ? `${description} · marcada` : description}
            data-slot={slot}
            className={cn(
              CELL,
              "h-[26px] scroll-mb-[30px] scroll-ml-[190px] scroll-mt-[46px] bg-[var(--ops-cell-bg)] p-0",
              hourEdges.has(cell.slot_start) && HOUR_EDGE,
            )}
            style={isSelected ? { ...style, ...SELECTED_CELL } : style}
          >
            {/* La excepción es el descanso: ocupa la fila entera, así que su nombre sí entra —se
                apoya sobre las celdas de al lado, que son iguales— y sin él se confunde con un
                break, que lleva el mismo gris. */}
            {day.is_rest && slot === 0 && (
              <span aria-hidden="true" className="block w-0 whitespace-nowrap pl-2 text-[11px]">
                {cell.content === null ? "Descanso" : label}
              </span>
            )}
          </td>
        );
      })}

      <td className={HOURS_CELL}>{row.dayHours.toFixed(1)}</td>
      <td className={cn(HOURS_CELL, "font-semibold")}>{row.weekHours.toFixed(1)}</td>
    </tr>
  );
});

/** La celda de la grilla debajo del puntero, o `null` si no es una franja. */
function cellPosition(target: EventTarget): GridCellPosition | null {
  if (!(target instanceof Element)) return null;
  const slot = target.closest<HTMLElement>("[data-slot]")?.dataset.slot;
  const row = target.closest<HTMLElement>("[data-row]")?.dataset.row;
  return slot === undefined || row === undefined ? null : { row: Number(row), slot: Number(slot) };
}

export function ProgramGrid({
  rows,
  range,
  slotMinutes,
  activities,
  statuses,
  showsDate,
  dirtyKeys,
  coverage,
  selection,
  onSelect,
  onErase,
  onOpenActions,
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
  const [showsCoverageDetail, setShowsCoverageDetail] = useState(false);

  const regionRef = useRef<HTMLDivElement>(null);
  const isDraggingRef = useRef(false);
  // El botón se puede soltar fuera de la grilla, y ahí también termina el arrastre.
  useEffect(() => {
    function stop() {
      isDraggingRef.current = false;
    }
    window.addEventListener("mouseup", stop);
    return () => window.removeEventListener("mouseup", stop);
  }, []);

  function handleMouseDown(event: MouseEvent) {
    if (onSelect === undefined || event.button !== 0) return;
    const cell = cellPosition(event.target);
    if (cell === null) return;
    // Sin esto el arrastre selecciona el texto de la página.
    event.preventDefault();
    regionRef.current?.focus({ preventScroll: true });
    isDraggingRef.current = true;
    onSelect({
      anchor: event.shiftKey && selection !== null ? selection.anchor : cell,
      focus: cell,
    });
  }

  function handleMouseOver(event: MouseEvent) {
    if (!isDraggingRef.current || onSelect === undefined || selection === null) return;
    const cell = cellPosition(event.target);
    if (cell !== null) onSelect({ anchor: selection.anchor, focus: cell });
  }

  function handleKeyDown(event: KeyboardEvent) {
    // Solo con el foco en la grilla: las teclas de sus botones son de ellos.
    if (onSelect === undefined || event.target !== event.currentTarget) return;
    if (event.key === "Escape") {
      onSelect(null);
      return;
    }
    if ((event.key === "Delete" || event.key === "Backspace") && selection !== null) {
      event.preventDefault();
      onErase?.();
      return;
    }
    const next = moveSelection(selection, event.key, event.shiftKey, {
      rows: rows.length,
      slots: slots.length,
    });
    if (next === null) return;
    event.preventDefault();
    onSelect(next);
    regionRef.current
      ?.querySelector(`[data-row="${next.focus.row}"] [data-slot="${next.focus.slot}"]`)
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  const bounds = selection === null ? null : selectionBounds(selection);
  const pinnedWidth = AGENT_WIDTH + (showsDate ? DAY_WIDTH + DATE_WIDTH : 0);
  const pinnedColumns = showsDate ? 3 : 1;
  const coverageRows = coverage !== null && showsCoverageDetail ? coverage.rows : [];

  return (
    // Con foco propio para poder recorrerla con el teclado. `isolate` encierra los `z-index` de las
    // columnas quietas: sin él se le montarían encima a un diálogo.
    <div
      ref={regionRef}
      role="region"
      aria-label="Grilla de programación"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      className="relative isolate min-h-[180px] overflow-auto border-l border-t border-[var(--divider)]"
    >
      <table
        className="w-full table-fixed border-separate border-spacing-0 text-left"
        style={{
          minWidth: pinnedWidth + slots.length * minSlotWidth(slotMinutes) + HOURS_WIDTH * 2,
        }}
      >
        <colgroup>
          {showsDate && (
            <>
              <col style={{ width: DAY_WIDTH }} />
              <col style={{ width: DATE_WIDTH }} />
            </>
          )}
          <col style={{ width: AGENT_WIDTH }} />
          {slots.map((slot) => (
            <col key={slot.slot_start} />
          ))}
          <col style={{ width: HOURS_WIDTH }} />
          <col style={{ width: HOURS_WIDTH }} />
        </colgroup>
        <thead>
          <tr>
            {showsDate && (
              <>
                <th
                  scope="col"
                  rowSpan={headRows}
                  className={cn(HEAD, HOUR_HEAD, "z-30")}
                  style={{ left: 0 }}
                >
                  Día
                </th>
                <th
                  scope="col"
                  rowSpan={headRows}
                  className={cn(HEAD, HOUR_HEAD, "z-30")}
                  style={{ left: DAY_WIDTH }}
                >
                  Fecha
                </th>
              </>
            )}
            <th
              scope="col"
              rowSpan={headRows}
              className={cn(HEAD, HOUR_HEAD, "z-30")}
              style={{ left: showsDate ? DAY_WIDTH + DATE_WIDTH : 0 }}
            >
              Agente
            </th>
            {hours.map((hour) => (
              <th
                key={hour.label}
                scope={hasMinutes ? "colgroup" : "col"}
                aria-label={hour.label}
                colSpan={hour.slots.length}
                className={cn(HEAD, HOUR_HEAD, HOUR_EDGE, "px-0 text-center tabular-nums")}
              >
                {/* Una sola franja de una hora partida no tiene ancho para "20:00". */}
                {hour.slots.length === 1 && slotMinutes < 60 ? hour.label.slice(0, 2) : hour.label}
              </th>
            ))}
            <th
              scope="col"
              rowSpan={headRows}
              title="Horas del día"
              className={cn(HEAD, HOUR_HEAD, "text-right leading-tight")}
            >
              Horas día
            </th>
            <th
              scope="col"
              rowSpan={headRows}
              title="Acumulado semanal"
              className={cn(HEAD, HOUR_HEAD, "text-right leading-tight")}
            >
              Horas sem.
            </th>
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
        <tbody
          onMouseDown={handleMouseDown}
          onMouseOver={handleMouseOver}
          className={onSelect === undefined ? undefined : "[&_[data-slot]]:cursor-cell"}
        >
          {rows.map((row, index) => {
            const isInside =
              bounds !== null && index >= bounds.firstRow && index <= bounds.lastRow;
            return (
              <GridRow
                key={row.key}
                row={row}
                index={index}
                hourEdges={hourEdges}
                range={stableRange}
                slotMinutes={slotMinutes}
                paint={paint}
                showsDate={showsDate}
                isDirty={dirtyKeys.has(dayKey(row.day.agent_id, row.day.date))}
                selectedFrom={isInside ? bounds.firstSlot : NONE}
                selectedTo={isInside ? bounds.lastSlot : NONE}
                onOpenActions={onOpenActions}
              />
            );
          })}
        </tbody>
        {coverage !== null && (
          <tfoot>
            {coverageRows.map((row, index) => (
              <CoverageRowCells
                key={row.activity_id}
                counts={row.counts}
                hours={hours}
                bottom={(coverageRows.length - index) * FOOT_HEIGHT}
                pinnedColumns={pinnedColumns}
                label={<span className="truncate">{row.activity_name}</span>}
              />
            ))}
            <CoverageRowCells
              counts={coverage.totals}
              hours={hours}
              bottom={0}
              pinnedColumns={pinnedColumns}
              isTotal
              label={
                <button
                  type="button"
                  aria-expanded={showsCoverageDetail}
                  title="Agentes de toda la campaña atendiendo en cada hora"
                  onClick={() => setShowsCoverageDetail((it) => !it)}
                  className="w-full text-left text-[var(--accent-700)] hover:underline"
                >
                  <span aria-hidden="true">{showsCoverageDetail ? "▾" : "▸"}</span> Cobertura
                </button>
              }
            />
          </tfoot>
        )}
      </table>
    </div>
  );
}

interface CoverageRowCellsProps {
  label: ReactNode;
  counts: CoverageCountsByHour;
  hours: readonly SlotHourGroup[];
  /** A qué distancia del borde de abajo se queda quieta. */
  bottom: number;
  pinnedColumns: number;
  isTotal?: boolean;
}

/** Una fila del pie: cuántos agentes hay en cada hora, debajo de las franjas de esa hora. */
function CoverageRowCells({
  label,
  counts,
  hours,
  bottom,
  pinnedColumns,
  isTotal = false,
}: CoverageRowCellsProps) {
  const weight = isTotal && "border-t border-t-[var(--neutral-700)] font-semibold";
  return (
    <tr>
      <th
        scope="row"
        colSpan={pinnedColumns}
        className={cn(FOOT_CELL, "left-0 z-30 px-2 text-left font-medium", weight)}
        style={{ bottom }}
      >
        {label}
      </th>
      {hours.map((hour) => {
        const count = counts[hour.label] ?? 0;
        return (
          <td
            key={hour.label}
            colSpan={hour.slots.length}
            className={cn(
              FOOT_CELL,
              HOUR_EDGE,
              "text-center",
              weight,
              // Una hora sin nadie es lo que hay que ver primero.
              count === 0 && (isTotal ? "bg-[var(--accent-100)] text-[var(--accent-800)]" : "text-[var(--neutral-700)]"),
            )}
            style={{ bottom }}
          >
            {count}
          </td>
        );
      })}
      <td colSpan={2} className={cn(FOOT_CELL, weight)} style={{ bottom }} />
    </tr>
  );
}
