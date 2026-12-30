"use client";

import { cn } from "@/lib/utils/cn";

/** Los dos catálogos de la pantalla: con qué se trabaja y con qué no se trabaja. */
export type CatalogTab = "activities" | "statuses";

const TABS: { id: CatalogTab; label: string }[] = [
  { id: "activities", label: "De la campaña" },
  { id: "statuses", label: "Ausencias y descansos" },
];

interface CatalogTabsProps {
  current: CatalogTab;
  onChange: (tab: CatalogTab) => void;
}

export function CatalogTabs({ current, onChange }: CatalogTabsProps) {
  return (
    <div role="group" aria-label="Catálogo" className="flex">
      {TABS.map((tab) => (
        <button
          key={tab.id}
          type="button"
          aria-pressed={tab.id === current}
          onClick={() => onChange(tab.id)}
          className={cn(
            "h-[38px] border border-l-0 border-[var(--accent)] px-4 text-sm first:border-l",
            tab.id === current
              ? "bg-[var(--accent-100)] font-semibold text-[var(--accent-800)]"
              : "text-[var(--accent-700)] hover:bg-[var(--accent-100)]",
          )}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
