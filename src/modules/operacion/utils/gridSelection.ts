// La selección de la grilla: un rectángulo de filas y franjas, más los que se hayan ido sumando.
//
// Se guarda como ancla y foco —dónde empezó y hasta dónde llega— y no como esquinas ordenadas: es lo
// que permite extenderla hacia cualquier lado con Mayúsculas o arrastrando hacia atrás.

export interface GridCellPosition {
  /** El índice de la fila en pantalla. */
  row: number;
  /** El índice de la franja. */
  slot: number;
}

export interface GridSelection {
  anchor: GridCellPosition;
  focus: GridCellPosition;
  /** Lo marcado antes con Ctrl o Espacio, que se conserva. Se pueden pisar: una celda está marcada o no. */
  others?: readonly GridSelectionBounds[];
}

/** Las esquinas ordenadas, las dos inclusive. */
export interface GridSelectionBounds {
  firstRow: number;
  lastRow: number;
  firstSlot: number;
  lastSlot: number;
}

export function selectionBounds({ anchor, focus }: GridSelection): GridSelectionBounds {
  return {
    firstRow: Math.min(anchor.row, focus.row),
    lastRow: Math.max(anchor.row, focus.row),
    firstSlot: Math.min(anchor.slot, focus.slot),
    lastSlot: Math.max(anchor.slot, focus.slot),
  };
}

function includes(rect: GridSelectionBounds, { row, slot }: GridCellPosition): boolean {
  return (
    row >= rect.firstRow && row <= rect.lastRow && slot >= rect.firstSlot && slot <= rect.lastSlot
  );
}

/** Todos los rectángulos marcados. */
export function selectionRects(selection: GridSelection): readonly GridSelectionBounds[] {
  return [...(selection.others ?? []), selectionBounds(selection)];
}

export function isSelected(selection: GridSelection, cell: GridCellPosition): boolean {
  return selectionRects(selection).some((rect) => includes(rect, cell));
}

/** Lo que queda de un rectángulo sin una de sus celdas: hasta cuatro pedazos. */
function withoutCell(rect: GridSelectionBounds, cell: GridCellPosition): GridSelectionBounds[] {
  if (!includes(rect, cell)) return [rect];
  const { row, slot } = cell;
  return [
    { ...rect, lastRow: row - 1 },
    { ...rect, firstRow: row + 1 },
    { ...rect, firstRow: row, lastRow: row, lastSlot: slot - 1 },
    { ...rect, firstRow: row, lastRow: row, firstSlot: slot + 1 },
  ].filter((it) => it.firstRow <= it.lastRow && it.firstSlot <= it.lastSlot);
}

/** La selección sin esa celda, o `null` si no queda nada. */
export function deselectCell(
  selection: GridSelection,
  cell: GridCellPosition,
): GridSelection | null {
  const rects = selectionRects(selection).flatMap((rect) => withoutCell(rect, cell));
  const active = rects.pop();
  if (active === undefined) return null;
  return {
    anchor: { row: active.firstRow, slot: active.firstSlot },
    focus: { row: active.lastRow, slot: active.lastSlot },
    others: rects,
  };
}

/** Un tramo de franjas de una fila, las dos inclusive. */
export interface SlotSpan {
  first: number;
  last: number;
}

/** Las franjas marcadas de una fila, en orden y unidas. */
export function selectedSpans(selection: GridSelection | null, row: number): SlotSpan[] {
  if (selection === null) return [];
  const spans = selectionRects(selection)
    .filter((rect) => row >= rect.firstRow && row <= rect.lastRow)
    .map((rect): SlotSpan => ({ first: rect.firstSlot, last: rect.lastSlot }))
    .sort((a, b) => a.first - b.first);

  const merged: SlotSpan[] = [];
  for (const span of spans) {
    const last = merged[merged.length - 1];
    if (last !== undefined && span.first <= last.last + 1) last.last = Math.max(last.last, span.last);
    else merged.push(span);
  }
  return merged;
}

const ARROWS: Record<string, GridCellPosition> = {
  ArrowUp: { row: -1, slot: 0 },
  ArrowDown: { row: 1, slot: 0 },
  ArrowLeft: { row: 0, slot: -1 },
  ArrowRight: { row: 0, slot: 1 },
};

/**
 * La selección después de una flecha, o `null` si la tecla no es una. Con `extend` (Mayúsculas) el
 * ancla queda donde estaba. Lo que se marcó antes con Ctrl o Espacio se conserva.
 */
export function moveSelection(
  selection: GridSelection | null,
  key: string,
  extend: boolean,
  size: { rows: number; slots: number },
): GridSelection | null {
  const step = ARROWS[key];
  if (step === undefined || size.rows === 0 || size.slots === 0) return null;
  if (selection === null) return { anchor: { row: 0, slot: 0 }, focus: { row: 0, slot: 0 } };

  const focus = {
    row: Math.min(size.rows - 1, Math.max(0, selection.focus.row + step.row)),
    slot: Math.min(size.slots - 1, Math.max(0, selection.focus.slot + step.slot)),
  };
  return { ...selection, anchor: extend ? selection.anchor : focus, focus };
}
