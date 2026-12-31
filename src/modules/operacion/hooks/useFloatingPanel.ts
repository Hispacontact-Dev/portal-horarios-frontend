"use client";

import { useCallback, useEffect, useRef, type RefObject } from "react";

export interface FloatingPanel {
  ref: RefObject<HTMLDivElement>;
  /** Cierra devolviendo el foco a donde estaba, para seguir con el teclado. */
  closeAndRefocus: () => void;
}

/**
 * El comportamiento de un panel flotante: toma el foco al abrirse y se cierra con Escape, al tocar
 * afuera o al desplazar lo que hay debajo.
 */
export function useFloatingPanel(onClose: () => void): FloatingPanel {
  const ref = useRef<HTMLDivElement>(null);
  const openerRef = useRef<Element | null>(null);
  // El que cierra en una referencia: quien lo pasa puede armarlo en cada render, y volver a correr el
  // efecto le sacaría el foco a la opción elegida.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  const closeAndRefocus = useCallback(() => {
    closeRef.current();
    if (openerRef.current instanceof HTMLElement) {
      openerRef.current.focus({ preventScroll: true });
    }
  }, []);

  useEffect(() => {
    openerRef.current = document.activeElement;
    const first =
      ref.current?.querySelector<HTMLButtonElement>("[data-autofocus]") ??
      ref.current?.querySelector<HTMLButtonElement>("button:not(:disabled)");
    first?.focus();

    function handlePointer(event: MouseEvent) {
      if (!ref.current?.contains(event.target as Node)) closeRef.current();
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") closeAndRefocus();
    }
    // Con la página o la grilla desplazadas, lo que lo abrió ya no está donde se lo midió.
    function handleScroll(event: Event) {
      if (!ref.current?.contains(event.target as Node)) closeRef.current();
    }
    document.addEventListener("mousedown", handlePointer);
    document.addEventListener("keydown", handleKey);
    window.addEventListener("scroll", handleScroll, true);
    return () => {
      document.removeEventListener("mousedown", handlePointer);
      document.removeEventListener("keydown", handleKey);
      window.removeEventListener("scroll", handleScroll, true);
    };
  }, [closeAndRefocus]);

  return { ref, closeAndRefocus };
}
