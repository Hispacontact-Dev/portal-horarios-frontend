"use client";

import { useEffect, useRef } from "react";

export interface FloatingMenuItem {
  label: string;
  onSelect: () => void;
  disabled?: boolean;
  /** Por qué no se puede, cuando está deshabilitada. */
  hint?: string;
}

/**
 * Un menú de acciones que se abre pegado a un botón.
 *
 * Va con posición fija y no colgado del botón porque se abre desde una fila de la grilla, que recorta
 * todo lo que se sale de ella. Quien lo usa tiene que montarlo **fuera** de un panel con `anim-up`: su
 * `transform` cambiaría contra qué se mide la posición.
 */
interface FloatingMenuProps {
  label: string;
  /** El rectángulo del botón que lo abrió. */
  anchor: DOMRect;
  items: readonly FloatingMenuItem[];
  onClose: () => void;
}

const WIDTH = 220;
const ITEM_HEIGHT = 34;

export function FloatingMenu({ label, anchor, items, onClose }: FloatingMenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  // El que cierra en una referencia: quien lo pasa puede armarlo en cada render, y volver a correr el
  // efecto le sacaría el foco a la opción elegida.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const opener = document.activeElement;
    ref.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();

    function handlePointer(event: MouseEvent) {
      if (!ref.current?.contains(event.target as Node)) closeRef.current();
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      closeRef.current();
      if (opener instanceof HTMLElement) opener.focus();
    }
    // Con la página o la grilla desplazadas, el botón ya no está donde se lo midió.
    function handleScroll() {
      closeRef.current();
    }
    document.addEventListener("mousedown", handlePointer);
    document.addEventListener("keydown", handleKey);
    window.addEventListener("scroll", handleScroll, true);
    return () => {
      document.removeEventListener("mousedown", handlePointer);
      document.removeEventListener("keydown", handleKey);
      window.removeEventListener("scroll", handleScroll, true);
    };
  }, []);

  const height = items.length * ITEM_HEIGHT + 10;
  const opensUp = anchor.bottom + height > window.innerHeight;

  return (
    <div
      ref={ref}
      role="group"
      aria-label={label}
      style={{
        width: WIDTH,
        left: Math.max(8, Math.min(anchor.left, window.innerWidth - WIDTH - 8)),
        top: opensUp ? anchor.top - height : anchor.bottom + 4,
      }}
      className="fixed z-20 border border-[var(--divider)] bg-[var(--bg)] py-1 shadow-lg"
    >
      {items.map((item) => (
        <button
          key={item.label}
          type="button"
          disabled={item.disabled}
          title={item.disabled ? item.hint : undefined}
          onClick={() => {
            onClose();
            item.onSelect();
          }}
          className="block h-[34px] w-full px-3 text-left text-[13px] text-[var(--text)] hover:bg-[var(--accent-100)] disabled:opacity-45 disabled:hover:bg-transparent"
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
