"use client";

import { useCallback, useEffect, useState, type RefObject } from "react";

/** De a cuántas filas se mueve la ventana: con una por una, cada píxel de rueda volvería a dibujar. */
const STEP = 8;
/** Filas de más arriba y abajo, para que un desplazamiento rápido no muestre el hueco. */
const OVERSCAN = 12;
/** Cuántas se dibujan antes de conocer el alto del contenedor. */
const INITIAL_VISIBLE = 40;

export interface RowWindow {
  /** La primera fila que hay que dibujar. */
  first: number;
  /** La siguiente a la última. */
  end: number;
  /** Lleva a la vista una fila que puede no estar dibujada. */
  revealRow: (row: number) => void;
}

/**
 * Qué filas de una tabla larga hay que dibujar: las que se ven y unas pocas más (T-055).
 *
 * Una campaña de doscientos agentes son mil cuatrocientas filas en la semana, y dibujarlas todas hace
 * lenta cualquier edición aunque ninguna cambie. **Pide filas de alto fijo**, que es lo que permite
 * saber cuáles se ven sin medirlas.
 */
export function useRowWindow(
  regionRef: RefObject<HTMLElement>,
  rowCount: number,
  rowHeight: number,
): RowWindow {
  const [range, setRange] = useState({ top: 0, visible: INITIAL_VISIBLE });

  useEffect(() => {
    const region = regionRef.current;
    if (region === null) return;

    function update() {
      const top = Math.floor(region!.scrollTop / rowHeight / STEP) * STEP;
      const visible = Math.ceil(region!.clientHeight / rowHeight) + STEP;
      setRange((prev) => (prev.top === top && prev.visible === visible ? prev : { top, visible }));
    }
    update();
    region.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(region);
    return () => {
      region.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, [regionRef, rowHeight]);

  const revealRow = useCallback(
    (row: number) => {
      const region = regionRef.current;
      if (region !== null) region.scrollTop = row * rowHeight - region.clientHeight / 2;
    },
    [regionRef, rowHeight],
  );

  // Con menos filas que antes —un filtro— el desplazamiento viejo puede quedar más allá del final.
  const top = Math.min(range.top, Math.max(0, rowCount - range.visible));
  return {
    first: Math.max(0, top - OVERSCAN),
    end: Math.min(rowCount, top + range.visible + OVERSCAN),
    revealRow,
  };
}
