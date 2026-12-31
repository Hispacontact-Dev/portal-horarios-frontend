"use client";

import { useRef, type KeyboardEvent } from "react";

import { cn } from "@/lib/utils/cn";

import { sameCellContent } from "../../engine/paint";
import { useFloatingPanel } from "../../hooks/useFloatingPanel";
import type { OpsCellVisual } from "../../theme/cell";
import type { ProgramCellContent } from "../../types/program";
import { normalizeSearchText } from "../../utils/agentsFilters";

export interface AssignOption {
  id: string;
  label: string;
  visual: OpsCellVisual;
  content: ProgramCellContent;
}

/**
 * Qué ponerle a lo marcado, pegado a la celda (T-057): las actividades que se pueden poner ahí, los
 * estados y vaciar. Es también el cambio directo desde la celda (T-058): abre parado en lo que la
 * celda tiene, se escribe el comienzo del nombre para saltar a otro y Enter lo pone.
 *
 * Va con posición fija porque la grilla recorta lo que se sale de ella, igual que `FloatingMenu`.
 */
interface AssignMenuProps {
  /** Qué hay marcado, en palabras. */
  title: string;
  /** Dónde se abrió: la celda o el puntero. */
  anchor: DOMRect;
  activities: readonly AssignOption[];
  statuses: readonly AssignOption[];
  /** Lo que ya tiene lo marcado, o `null` si está vacío o es distinto. */
  current: ProgramCellContent | null;
  /** `null` es vaciar. */
  onAssign: (content: ProgramCellContent | null, name: string) => void;
  onClose: () => void;
}

const WIDTH = 230;
const ITEM_HEIGHT = 27;
const MARGIN = 8;

/** Cuánto se espera otra letra antes de empezar a buscar de nuevo. */
const TYPING_MS = 800;

const ITEM_CLASS =
  "flex w-full items-center gap-2 px-3 text-left text-[13px] text-[var(--text)] hover:bg-[var(--accent-100)] focus-visible:bg-[var(--accent-100)]";

export function AssignMenu({
  title,
  anchor,
  activities,
  statuses,
  current,
  onAssign,
  onClose,
}: AssignMenuProps) {
  const typedRef = useRef({ text: "", at: 0 });
  const { ref, closeAndRefocus } = useFloatingPanel(onClose);

  function choose(content: ProgramCellContent | null, name: string) {
    closeAndRefocus();
    onAssign(content, name);
  }

  function onKeyDown(event: KeyboardEvent) {
    const items = [...(ref.current?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
    if (event.key.length === 1 && event.key !== " " && !event.ctrlKey && !event.metaKey) {
      const { text, at } = typedRef.current;
      const typed = (event.timeStamp - at < TYPING_MS ? text : "") + normalizeSearchText(event.key);
      typedRef.current = { text: typed, at: event.timeStamp };
      items.find((item) => normalizeSearchText(item.textContent ?? "").startsWith(typed))?.focus();
      return;
    }
    const focused = items.indexOf(document.activeElement as HTMLButtonElement);
    const target = {
      ArrowDown: (focused + 1) % items.length,
      ArrowUp: (focused - 1 + items.length) % items.length,
      Home: 0,
      End: items.length - 1,
    }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    items[target]?.focus();
  }

  // El título, las opciones, "Vaciar" y las dos líneas que los separan.
  const height = Math.min(
    (activities.length + statuses.length + 1) * ITEM_HEIGHT + 60,
    window.innerHeight - MARGIN * 2,
  );

  function renderOption({ id, label, visual, content }: AssignOption) {
    const isCurrent = current !== null && sameCellContent(current, content);
    return (
      <button
        key={id}
        type="button"
        aria-current={isCurrent || undefined}
        data-autofocus={isCurrent || undefined}
        onClick={() => choose(content, label)}
        className={ITEM_CLASS}
        style={{ height: ITEM_HEIGHT }}
      >
        <span
          aria-hidden="true"
          className={cn("h-[14px] w-[14px] shrink-0", visual.className)}
          style={visual.style}
        />
        <span className={cn("truncate", isCurrent && "font-semibold")}>{label}</span>
        {isCurrent && (
          <span aria-hidden="true" className="ml-auto">
            ✓
          </span>
        )}
      </button>
    );
  }

  return (
    <div
      ref={ref}
      role="group"
      aria-label="Asignar a lo marcado"
      onKeyDown={onKeyDown}
      onContextMenu={(event) => event.preventDefault()}
      style={{
        width: WIDTH,
        maxHeight: height,
        left: Math.max(MARGIN, Math.min(anchor.left, window.innerWidth - WIDTH - MARGIN)),
        top: Math.max(MARGIN, Math.min(anchor.bottom + 2, window.innerHeight - height - MARGIN)),
      }}
      className="fixed z-20 overflow-y-auto border border-[var(--divider)] bg-[var(--bg)] pb-1 shadow-lg"
    >
      <p className="truncate px-3 py-1.5 text-[11px] text-[var(--neutral-700)]" title={title}>
        {title}
      </p>
      {activities.length === 0 ? (
        <p className="px-3 pb-1.5 text-[12px] text-[var(--neutral-700)]">
          Nadie de lo marcado tiene actividades habilitadas.
        </p>
      ) : (
        activities.map(renderOption)
      )}
      <div className="mt-1 border-t border-[var(--divider)] pt-1">{statuses.map(renderOption)}</div>
      <div className="mt-1 border-t border-[var(--divider)] pt-1">
        <button
          type="button"
          onClick={() => choose(null, "")}
          className={ITEM_CLASS}
          style={{ height: ITEM_HEIGHT }}
        >
          Vaciar
        </button>
      </div>
    </div>
  );
}
