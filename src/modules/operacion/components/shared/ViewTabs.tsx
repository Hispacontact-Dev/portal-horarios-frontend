"use client";

import { cn } from "@/lib/utils/cn";

export interface ViewTab<T extends string> {
  id: T;
  label: string;
  /** Cuántas filas tiene esa vista. Sin nada adentro no se puede elegir. */
  count: number;
}

/**
 * Las vistas de una misma tabla, con su conteo: "Sin descanso (12)" es a la vez el aviso y el camino
 * para resolverlo.
 */
interface ViewTabsProps<T extends string> {
  label: string;
  tabs: readonly ViewTab<T>[];
  value: T;
  onChange: (id: T) => void;
}

export function ViewTabs<T extends string>({ label, tabs, value, onChange }: ViewTabsProps<T>) {
  return (
    <div role="group" aria-label={label} className="flex">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          aria-pressed={value === tab.id}
          // La vista puesta no se deshabilita aunque se vacíe: es lo que pasa al resolver el último.
          disabled={tab.count === 0 && value !== tab.id}
          onClick={() => onChange(tab.id)}
          className={cn(
            "h-[34px] border border-l-0 border-[var(--divider)] px-3 text-[13px] first:border-l disabled:opacity-45",
            value === tab.id
              ? "bg-[var(--accent-800)] font-semibold text-[var(--bg)]"
              : "text-[var(--text)] enabled:hover:bg-[var(--accent-100)]",
          )}
        >
          {tab.label} ({tab.count})
        </button>
      ))}
    </div>
  );
}
