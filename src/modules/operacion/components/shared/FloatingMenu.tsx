"use client";

import { useFloatingPanel } from "../../hooks/useFloatingPanel";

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
  const { ref } = useFloatingPanel(onClose);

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
