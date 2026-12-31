"use client";

import {
  useEffect,
  useRef,
  type KeyboardEvent,
  type MouseEvent,
  type RefObject,
} from "react";

import {
  moveSelection,
  type GridCellPosition,
  type GridSelection,
} from "../utils/gridSelection";

/**
 * Marcar un rectángulo de celdas con el ratón o el teclado: arrastrar, Mayúsculas para extender,
 * flechas para moverse, Suprimir para vaciar y Escape para desmarcar.
 *
 * Lo comparten la grilla de Programación y la matriz de turnos. La tabla marca cada celda con
 * `data-slot` y cada fila con `data-row`: un solo escuchador en el cuerpo en vez de miles.
 */
interface UseGridSelectionOptions {
  rowCount: number;
  slotCount: number;
  selection: GridSelection | null;
  /** Sin esto las celdas no se marcan: es la tabla de quien solo consulta. */
  onSelect: ((selection: GridSelection | null) => void) | undefined;
  onErase?: (() => void) | undefined;
  /** Con la tabla dibujada por partes: lleva a la vista una fila que todavía no está dibujada. */
  onRevealRow?: ((row: number) => void) | undefined;
  regionRef: RefObject<HTMLDivElement>;
}

export interface GridSelectionHandlers {
  /** En el contenedor de `regionRef`, que es el que tiene el foco. */
  onKeyDown: (event: KeyboardEvent) => void;
  /** Los dos van en el cuerpo de la tabla. */
  onMouseDown: (event: MouseEvent) => void;
  onMouseOver: (event: MouseEvent) => void;
}

/** La celda debajo del puntero, o `null` si no es una que se pueda marcar. */
function cellPosition(target: EventTarget): GridCellPosition | null {
  if (!(target instanceof Element)) return null;
  const slot = target.closest<HTMLElement>("[data-slot]")?.dataset.slot;
  const row = target.closest<HTMLElement>("[data-row]")?.dataset.row;
  return slot === undefined || row === undefined ? null : { row: Number(row), slot: Number(slot) };
}

export function useGridSelection({
  rowCount,
  slotCount,
  selection,
  onSelect,
  onErase,
  onRevealRow,
  regionRef,
}: UseGridSelectionOptions): GridSelectionHandlers {
  const isDraggingRef = useRef(false);

  // El botón se puede soltar fuera de la grilla, y ahí también termina el arrastre.
  useEffect(() => {
    function stop() {
      isDraggingRef.current = false;
    }
    window.addEventListener("mouseup", stop);
    return () => window.removeEventListener("mouseup", stop);
  }, []);

  function onMouseDown(event: MouseEvent) {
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

  function onMouseOver(event: MouseEvent) {
    if (!isDraggingRef.current || onSelect === undefined || selection === null) return;
    const cell = cellPosition(event.target);
    if (cell !== null) onSelect({ anchor: selection.anchor, focus: cell });
  }

  function onKeyDown(event: KeyboardEvent) {
    // Solo con el foco en la grilla: las teclas de sus botones son de ellos.
    if (onSelect === undefined || event.target !== event.currentTarget) return;
    if (event.key === "Escape") {
      onSelect(null);
      return;
    }
    if ((event.key === "Delete" || event.key === "Backspace") && selection !== null) {
      if (onErase === undefined) return;
      event.preventDefault();
      onErase();
      return;
    }
    const next = moveSelection(selection, event.key, event.shiftKey, {
      rows: rowCount,
      slots: slotCount,
    });
    if (next === null) return;
    event.preventDefault();
    onSelect(next);
    const cell = regionRef.current?.querySelector(
      `[data-row="${next.focus.row}"] [data-slot="${next.focus.slot}"]`,
    );
    if (cell) cell.scrollIntoView({ block: "nearest", inline: "nearest" });
    else onRevealRow?.(next.focus.row);
  }

  return { onKeyDown, onMouseDown, onMouseOver };
}
