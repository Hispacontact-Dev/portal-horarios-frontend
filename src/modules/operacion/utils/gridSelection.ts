// La selección de la grilla: un rectángulo de filas y franjas.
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

const ARROWS: Record<string, GridCellPosition> = {
  ArrowUp: { row: -1, slot: 0 },
  ArrowDown: { row: 1, slot: 0 },
  ArrowLeft: { row: 0, slot: -1 },
  ArrowRight: { row: 0, slot: 1 },
};

/**
 * La selección después de una flecha, o `null` si la tecla no es una. Con `extend` (Mayúsculas) el
 * ancla queda donde estaba.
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
  return { anchor: extend ? selection.anchor : focus, focus };
}
