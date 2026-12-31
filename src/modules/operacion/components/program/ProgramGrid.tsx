"use client";

import { Fragment, memo, useMemo, useRef, useState, type ReactNode } from "react";

import { cn } from "@/lib/utils/cn";
import { weekdayOf } from "@/lib/utils/week";

import { sameCellContent } from "../../engine/paint";
import { buildDayCells, type DayGridCell } from "../../engine/program";
import { dayKey } from "../../engine/draft";
import { buildSlots } from "../../engine/slots";
import { useGridSelection } from "../../hooks/useGridSelection";
import { useRowWindow } from "../../hooks/useRowWindow";
import { CONFLICT_STYLE, opsCellVisual, type OpsCellStyle } from "../../theme/cell";
import type { AbsenceStatus } from "../../types/absenceStatus";
import type { Activity } from "../../types/activity";
import type { CoverageCountsByHour, CoverageTable } from "../../types/coverage";
import type { Slot, SlotMinutes, TimeRange, Weekday } from "../../types/primitives";
import type { DayProgram, ProgramCellContent } from "../../types/program";
import { cellConflict, type CellConflictRules } from "../../utils/cellConflict";
import { formatOpsDate, formatSlotLabel } from "../../utils/format";
import { selectedSpans, type GridSelection } from "../../utils/gridSelection";
import {
  fitsSlots,
  slotHourGroups,
  type ProgramGridRow,
  type SlotHourGroup,
} from "../../utils/programGrid";
import { contractedHoursLabel } from "../../utils/shiftHoursSummary";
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
 * qué hacer con lo marcado es de la vista.
 *
 * **Dibuja solo las filas que se ven** (T-055): por eso todas miden lo mismo, `ROW_HEIGHT`.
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
  /** Con qué se decide qué celdas marcar en conflicto. Memorizado: si cambia, se pinta todo. */
  conflictRules: CellConflictRules;
  /** Las horas semanales contratadas de cada agente. Del que no está no se sabe, y no se compara. */
  contractedByAgent: ReadonlyMap<string, number>;
  /** Los agente-día con cambios sin guardar. */
  dirtyKeys: ReadonlySet<string>;
  /** La cobertura del día, o `null` si no hay un solo día del cual contarla. */
  coverage: CoverageTable | null;
  selection: GridSelection | null;
  /** Sin esto las franjas no se marcan: es la grilla de quien solo consulta. */
  onSelect?: (selection: GridSelection | null) => void;
  /** Suprimir sobre lo marcado. */
  onErase?: () => void;
  /** Clic derecho, doble clic o Enter sobre lo marcado: abre qué ponerle. */
  onOpenMenu?: (anchor: DOMRect) => void;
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
const DAY_HOURS_WIDTH = 50;
const WEEK_HOURS_WIDTH = 88;

const PINNED_CELL = cn(CELL, "sticky z-10 bg-[var(--bg)] px-2 text-[12px]");
// Quietas a la derecha: con la semana entera quedaban fuera de la pantalla.
const HOURS_CELL = cn(PINNED_CELL, "text-right tabular-nums");

/** El alto de una fila. Fijo: de él sale cuáles se ven (`useRowWindow`). */
const ROW_HEIGHT = 26;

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

/**
 * Cuántas celdas seguidas llevan la misma ausencia desde esa, o 0 si no es donde empieza una.
 *
 * Una celda en conflicto corta la cuenta: ahí va el "!", y el nombre lo taparía.
 */
function absenceRunAt(
  cells: readonly DayGridCell[],
  conflicts: readonly (string | null)[],
  index: number,
): number {
  const content = cells[index]!.content;
  if (content?.kind !== "absence" || conflicts[index] !== null) return 0;
  const isSame = (at: number) => {
    const other = cells[at]?.content ?? null;
    return other !== null && conflicts[at] === null && sameCellContent(other, content);
  };
  if (isSame(index - 1)) return 0;
  let end = index + 1;
  while (isSame(end)) end += 1;
  return end - index;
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
  conflictRules: CellConflictRules;
  contractedHours: number | null;
  index: number;
  headRows: number;
  showsDate: boolean;
  isDirty: boolean;
  /** Las franjas marcadas de esta fila, "2-5,8-8". Es texto para que la fila se compare por valor. */
  selectedKey: string;
  /** Si se puede marcar: ahí el agente y el día también marcan. */
  isSelectable: boolean;
  onOpenActions: ((day: DayProgram, anchor: DOMRect) => void) | undefined;
}

/** Si la franja está entre las marcadas de `selectedKey`. */
function isSlotIn(spans: readonly (readonly number[])[], slot: number): boolean {
  return spans.some(([from, to]) => slot >= from! && slot <= to!);
}

/**
 * Una fila. Memorizada: marcar o editar un día vuelve a pintar las filas de ese agente y no las cien.
 * Depende de que `programGridRows` conserve las filas que no cambiaron.
 */
const GridRow = memo(function GridRow({
  row,
  hourEdges,
  range,
  slotMinutes,
  paint,
  conflictRules,
  contractedHours,
  index,
  headRows,
  showsDate,
  isDirty,
  selectedKey,
  isSelectable,
  onOpenActions,
}: GridRowProps) {
  const selected =
    selectedKey === "" ? [] : selectedKey.split(",").map((span) => span.split("-").map(Number));
  const { day } = row;
  const fits = fitsSlots(day, range, slotMinutes);
  const cells = buildDayCells(day, range, slotMinutes);
  const conflicts = cells.map((cell) => cellConflict(day, cell, conflictRules, isDirty));

  return (
    <tr data-row={index} aria-rowindex={index + headRows + 1}>
      {showsDate && (
        <>
          <td
            data-pick="group"
            title={isSelectable ? "Marcar el día completo" : undefined}
            className={PINNED_CELL}
            style={{ left: 0 }}
          >
            {SHORT_WEEKDAY[weekdayOf(day.date)]}
          </td>
          <td
            data-pick="group"
            title={isSelectable ? "Marcar el día completo" : undefined}
            className={cn(PINNED_CELL, "tabular-nums")}
            style={{ left: DAY_WIDTH }}
          >
            {formatOpsDate(day.date)}
          </td>
        </>
      )}
      <th
        scope="row"
        data-pick="row"
        title={isSelectable ? `${row.fullName} · marcar la fila` : row.fullName}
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

      {cells.map((cell, slot) => {
        const { label, style } = paint(cell);
        const conflict = conflicts[slot] ?? null;
        const description = `${formatSlotLabel(cell)} · ${label}${conflict === null ? "" : ` · Conflicto: ${conflict}`}`;
        const absenceRun = absenceRunAt(cells, conflicts, slot);
        const isSelected = isSlotIn(selected, slot);
        return (
          <td
            key={cell.slot_start}
            // La actividad no lleva texto a la vista: a este ancho el nombre no entra, y lo que se
            // lee de un vistazo es el color. Qué es cada color lo dice la leyenda, y a un lector de
            // pantalla se lo dice la etiqueta, que no repite el agente porque es el título de la fila.
            title={`${row.fullName} · ${description}`}
            aria-label={isSelected ? `${description} · marcada` : description}
            data-slot={slot}
            className={cn(
              CELL,
              "h-[26px] scroll-mb-[30px] scroll-ml-[190px] scroll-mr-[144px] scroll-mt-[46px] bg-[var(--ops-cell-bg)] p-0 text-[var(--ops-cell-fg)]",
              hourEdges.has(cell.slot_start) && HOUR_EDGE,
            )}
            style={
              conflict === null && !isSelected
                ? style
                : {
                    ...style,
                    ...(conflict === null ? null : CONFLICT_STYLE),
                    ...(isSelected ? SELECTED_CELL : null),
                  }
            }
          >
            {/* Las ausencias sí llevan su nombre: todas tienen el mismo gris, y sin él un break se
                confunde con un permiso. Se apoya sobre las celdas de al lado, que son iguales, y se
                corta donde terminan. */}
            {(absenceRun > 0 || (day.is_rest && cell.content === null && slot === 0)) && (
              <span
                aria-hidden="true"
                className={cn(
                  "block overflow-hidden whitespace-nowrap pl-px text-[10px]",
                  // "Break" en una sola franja de 30 minutos entra justo.
                  absenceRun === 1 && "tracking-tighter",
                )}
                style={{ width: `${(absenceRun || cells.length) * 100}%` }}
              >
                {cell.content === null ? "Descanso" : label}
              </span>
            )}
            {conflict !== null && (
              <span aria-hidden="true" className="block text-center text-[12px] font-bold">
                !
              </span>
            )}
          </td>
        );
      })}

      <td className={HOURS_CELL} style={{ right: WEEK_HOURS_WIDTH }}>
        {row.dayHours.toFixed(1)}
      </td>
      <td
        className={cn(HOURS_CELL, "right-0 whitespace-nowrap")}
        title={
          contractedHours === null
            ? undefined
            : `${row.fullName} · ${contractedHoursLabel(row.weekHours, contractedHours)}`
        }
      >
        <span className="font-semibold">{row.weekHours.toFixed(1)}</span>
        {contractedHours !== null && (
          <span className="text-[var(--neutral-700)]"> / {contractedHours.toFixed(1)}</span>
        )}
      </td>
    </tr>
  );
});

export function ProgramGrid({
  rows,
  range,
  slotMinutes,
  activities,
  statuses,
  showsDate,
  conflictRules,
  contractedByAgent,
  dirtyKeys,
  coverage,
  selection,
  onSelect,
  onErase,
  onOpenMenu,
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
  const { first, end: endRow, revealRow } = useRowWindow(regionRef, rows.length, ROW_HEIGHT);
  const grid = useGridSelection({
    regionRef,
    onRevealRow: revealRow,
    rowCount: rows.length,
    slotCount: slots.length,
    selection,
    onSelect,
    onErase,
    onOpenMenu,
    isMultiple: true,
    // Las filas van por día, así que las de uno son seguidas.
    rowGroupOf: (index) => {
      const date = rows[index]?.day.date;
      const from = rows.findIndex((row) => row.day.date === date);
      const next = rows.findIndex((row, at) => at > from && row.day.date !== date);
      return { first: from, last: (next === -1 ? rows.length : next) - 1 };
    },
  });
  const pinnedWidth = AGENT_WIDTH + (showsDate ? DAY_WIDTH + DATE_WIDTH : 0);
  const pinnedColumns = showsDate ? 3 : 1;
  const columnCount = pinnedColumns + slots.length + 2;
  const coverageRows = coverage !== null && showsCoverageDetail ? coverage.rows : [];

  return (
    // Con foco propio para poder recorrerla con el teclado. `isolate` encierra los `z-index` de las
    // columnas quietas: sin él se le montarían encima a un diálogo.
    <div
      ref={regionRef}
      role="region"
      aria-label="Grilla de programación"
      tabIndex={0}
      onKeyDown={grid.onKeyDown}
      onContextMenu={grid.onContextMenu}
      onDoubleClick={grid.onDoubleClick}
      className="relative isolate min-h-[180px] overflow-auto border-l border-t border-[var(--divider)]"
    >
      <table
        // Las filas que no están dibujadas también cuentan para un lector de pantalla.
        aria-rowcount={rows.length + headRows}
        onMouseDown={grid.onMouseDown}
        onMouseOver={grid.onMouseOver}
        className={cn(
          "w-full table-fixed border-separate border-spacing-0 text-left",
          onSelect !== undefined &&
            "[&_[data-pick]]:cursor-pointer [&_[data-slot]]:cursor-cell [&_[data-slots]]:cursor-pointer",
        )}
        style={{
          minWidth: pinnedWidth + slots.length * minSlotWidth(slotMinutes) + DAY_HOURS_WIDTH + WEEK_HOURS_WIDTH,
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
          <col style={{ width: DAY_HOURS_WIDTH }} />
          <col style={{ width: WEEK_HOURS_WIDTH }} />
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
              data-slots={`0-${slots.length - 1}`}
              title={onSelect === undefined ? undefined : "Marcar todo"}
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
                data-slots={`${slots.indexOf(hour.slots[0]!)}-${slots.indexOf(hour.slots[0]!) + hour.slots.length - 1}`}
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
              title="Horas programadas del día, sin break ni almuerzo"
              className={cn(HEAD, HOUR_HEAD, "z-30 text-right leading-tight")}
              style={{ right: WEEK_HOURS_WIDTH }}
            >
              Horas día
            </th>
            <th
              scope="col"
              rowSpan={headRows}
              title="Horas programadas en la semana, sin break ni almuerzo, y las contratadas"
              className={cn(HEAD, HOUR_HEAD, "right-0 z-30 text-right leading-tight")}
            >
              Semana / contrato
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
                      data-slots={`${slots.indexOf(slot)}-${slots.indexOf(slot)}`}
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
          <SpacerRow columns={columnCount} height={first * ROW_HEIGHT} />
          {rows.slice(first, endRow).map((row, offset) => {
            const index = first + offset;
            return (
              <GridRow
                key={row.key}
                row={row}
                index={index}
                headRows={headRows}
                hourEdges={hourEdges}
                range={stableRange}
                slotMinutes={slotMinutes}
                paint={paint}
                conflictRules={conflictRules}
                contractedHours={contractedByAgent.get(row.day.agent_id) ?? null}
                showsDate={showsDate}
                isDirty={dirtyKeys.has(dayKey(row.day.agent_id, row.day.date))}
                selectedKey={selectedSpans(selection, index)
                  .map(({ first: from, last: to }) => `${from}-${to}`)
                  .join()}
                isSelectable={onSelect !== undefined}
                onOpenActions={onOpenActions}
              />
            );
          })}
          <SpacerRow columns={columnCount} height={(rows.length - endRow) * ROW_HEIGHT} />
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

/** El lugar de las filas que no se dibujan, para que la barra de desplazamiento sea la de todas. */
function SpacerRow({ height, columns }: { height: number; columns: number }) {
  if (height === 0) return null;
  return (
    <tr aria-hidden="true">
      <td colSpan={columns} className="p-0" style={{ height }} />
    </tr>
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
      <td colSpan={2} className={cn(FOOT_CELL, "right-0 z-30", weight)} style={{ bottom }} />
    </tr>
  );
}
