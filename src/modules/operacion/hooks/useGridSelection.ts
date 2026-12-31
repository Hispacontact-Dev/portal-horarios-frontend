"use client";

import {
  useEffect,
  useRef,
  type KeyboardEvent,
  type MouseEvent,
  type RefObject,
} from "react";

import {
  deselectCell,
  isSelected,
  moveSelection,
  selectionBounds,
  selectionRects,
  type GridSelection,
  type GridSelectionBounds,
} from "../utils/gridSelection";

/**
 * Marcar celdas con el ratón o el teclado.
 *
 *   - Ratón: clic, arrastrar, Mayúsculas para extender y Ctrl para sumar o sacar.
 *   - Teclado: flechas, Mayúsculas + flechas para extender, Ctrl + A para todo, Suprimir para vaciar y
 *     Escape para desmarcar. Mayúsculas + Espacio marca la fila y Ctrl + Espacio la columna.
 *
 * Lo comparten la grilla de Programación y la matriz de turnos. La tabla dice qué es cada cosa con
 * atributos —un solo escuchador en vez de miles—: `data-row` en cada fila y, donde se toca,
 * `data-slot` en la celda, `data-pick="row"` en el nombre de la fila, `data-pick="group"` en lo que
 * marca varias filas a la vez y `data-slots="2-3"` en el encabezado de una o más columnas.
 */
interface UseGridSelectionOptions {
  rowCount: number;
  slotCount: number;
  selection: GridSelection | null;
  /** Sin esto las celdas no se marcan: es la tabla de quien solo consulta. */
  onSelect: ((selection: GridSelection | null) => void) | undefined;
  onErase?: (() => void) | undefined;
  /**
   * Sumar rectángulos sueltos con Ctrl o Espacio. Sin esto la selección es siempre uno solo, que es
   * lo que entiende la matriz de turnos.
   */
  isMultiple?: boolean;
  /** Las filas que marca `data-pick="group"` desde esa: las del mismo día, por ejemplo. */
  rowGroupOf?: ((row: number) => { first: number; last: number }) | undefined;
  /** Con la tabla dibujada por partes: lleva a la vista una fila que todavía no está dibujada. */
  onRevealRow?: ((row: number) => void) | undefined;
  regionRef: RefObject<HTMLDivElement>;
}

export interface GridSelectionHandlers {
  /** En el contenedor de `regionRef`, que es el que tiene el foco. */
  onKeyDown: (event: KeyboardEvent) => void;
  /** Los dos van en la tabla. */
  onMouseDown: (event: MouseEvent) => void;
  onMouseOver: (event: MouseEvent) => void;
}

/** El rectángulo que une a los dos, con el ancla del lado de `from`. */
function spanning(
  from: GridSelectionBounds,
  to: GridSelectionBounds,
): Pick<GridSelection, "anchor" | "focus"> {
  const isUp = to.firstRow < from.firstRow;
  const isLeft = to.firstSlot < from.firstSlot;
  return {
    anchor: {
      row: isUp ? from.lastRow : from.firstRow,
      slot: isLeft ? from.lastSlot : from.firstSlot,
    },
    focus: { row: isUp ? to.firstRow : to.lastRow, slot: isLeft ? to.firstSlot : to.lastSlot },
  };
}

export function useGridSelection({
  rowCount,
  slotCount,
  selection,
  onSelect,
  onErase,
  isMultiple = false,
  rowGroupOf,
  onRevealRow,
  regionRef,
}: UseGridSelectionOptions): GridSelectionHandlers {
  /** Dónde empezó el arrastre, o `null` si no hay uno. */
  const dragRef = useRef<GridSelectionBounds | null>(null);

  // El botón se puede soltar fuera de la grilla, y ahí también termina el arrastre.
  useEffect(() => {
    function stop() {
      dragRef.current = null;
    }
    window.addEventListener("mouseup", stop);
    return () => window.removeEventListener("mouseup", stop);
  }, []);

  const lastRow = rowCount - 1;
  const lastSlot = slotCount - 1;

  /** Lo que marca tocar ahí, o `null` si no es algo que se pueda marcar. */
  function areaOf(target: EventTarget): GridSelectionBounds | null {
    // Los botones de la fila son acciones, no parte de lo que se marca.
    if (!(target instanceof Element) || target.closest("button") !== null) return null;

    const columns = target.closest<HTMLElement>("[data-slots]")?.dataset.slots?.split("-");
    if (columns !== undefined) {
      return {
        firstRow: 0,
        lastRow,
        firstSlot: Number(columns[0]),
        lastSlot: Number(columns[1]),
      };
    }

    const rowText = target.closest<HTMLElement>("[data-row]")?.dataset.row;
    if (rowText === undefined) return null;
    const row = Number(rowText);

    const slotText = target.closest<HTMLElement>("[data-slot]")?.dataset.slot;
    if (slotText !== undefined) {
      const slot = Number(slotText);
      return { firstRow: row, lastRow: row, firstSlot: slot, lastSlot: slot };
    }

    const pick = target.closest<HTMLElement>("[data-pick]")?.dataset.pick;
    if (pick === undefined) return null;
    const group = pick === "group" ? rowGroupOf?.(row) : undefined;
    return {
      firstRow: group?.first ?? row,
      lastRow: group?.last ?? row,
      firstSlot: 0,
      lastSlot,
    };
  }

  function onMouseDown(event: MouseEvent) {
    if (onSelect === undefined || event.button !== 0 || rowCount === 0) return;
    const area = areaOf(event.target);
    if (area === null) return;
    // Sin esto el arrastre selecciona el texto de la página.
    event.preventDefault();
    regionRef.current?.focus({ preventScroll: true });

    const isAdding = isMultiple && (event.ctrlKey || event.metaKey) && selection !== null;
    if (event.shiftKey && selection !== null) {
      const { anchor } = selection;
      // El ancla queda; lo tocado puede ser una fila o una columna entera, y se extiende hasta ahí.
      const from = {
        firstRow: anchor.row,
        lastRow: anchor.row,
        firstSlot: anchor.slot,
        lastSlot: anchor.slot,
      };
      dragRef.current = from;
      onSelect({ ...selection, ...spanning(from, area) });
      return;
    }

    if (isAdding) {
      const cell = { row: area.firstRow, slot: area.firstSlot };
      const isOneCell = area.firstRow === area.lastRow && area.firstSlot === area.lastSlot;
      if (isOneCell && isSelected(selection, cell)) {
        onSelect(deselectCell(selection, cell));
        return;
      }
    }
    dragRef.current = area;
    onSelect({
      ...spanning(area, area),
      ...(isAdding ? { others: selectionRects(selection) } : {}),
    });
  }

  function onMouseOver(event: MouseEvent) {
    if (dragRef.current === null || onSelect === undefined || selection === null) return;
    const area = areaOf(event.target);
    if (area !== null) onSelect({ ...selection, ...spanning(dragRef.current, area) });
  }

  /** Lo que marca un atajo, o `undefined` si la tecla no es uno. */
  function shortcut(event: KeyboardEvent): GridSelection | null | undefined {
    const isCtrl = event.ctrlKey || event.metaKey;
    if (isCtrl && event.key.toLowerCase() === "a") {
      return { anchor: { row: 0, slot: 0 }, focus: { row: lastRow, slot: lastSlot } };
    }
    if (event.key !== " " || selection === null) return undefined;

    const { firstRow, firstSlot, ...bounds } = selectionBounds(selection);
    if (event.shiftKey) {
      return {
        ...selection,
        anchor: { row: firstRow, slot: 0 },
        focus: { row: bounds.lastRow, slot: lastSlot },
      };
    }
    if (isCtrl) {
      return {
        ...selection,
        anchor: { row: 0, slot: firstSlot },
        focus: { row: lastRow, slot: bounds.lastSlot },
      };
    }
    if (!isMultiple) return undefined;
    // Espacio deja fijo lo marcado para seguir con las flechas y marcar en otro lado.
    return { ...selection, others: selectionRects(selection) };
  }

  function onKeyDown(event: KeyboardEvent) {
    // Solo con el foco en la grilla: las teclas de sus botones son de ellos.
    if (onSelect === undefined || rowCount === 0 || event.target !== event.currentTarget) return;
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
    const chosen = shortcut(event);
    if (chosen !== undefined) {
      event.preventDefault();
      onSelect(chosen);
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
