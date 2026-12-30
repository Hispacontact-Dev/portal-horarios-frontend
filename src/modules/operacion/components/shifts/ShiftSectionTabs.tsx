import { cn } from "@/lib/utils/cn";

import { opsSectionByKey } from "../../utils/sections";
import { ScopedLink } from "../layout/ScopedLink";

const LIBRARY_PATH = opsSectionByKey("turnos").path;

/**
 * Las dos mitades de Turnos: quién trabaja cuándo esta semana, y los turnos que se pueden asignar.
 */
const TABS = [
  { id: "week", label: "Semana", path: `${LIBRARY_PATH}/matriz` },
  { id: "library", label: "Biblioteca", path: LIBRARY_PATH },
] as const;

export function ShiftSectionTabs({ current }: { current: (typeof TABS)[number]["id"] }) {
  return (
    <nav aria-label="Turnos" className="flex">
      {TABS.map((tab) => (
        <ScopedLink
          key={tab.id}
          href={tab.path}
          {...(tab.id === current ? { "aria-current": "page" as const } : {})}
          className={cn(
            "flex h-[38px] items-center border border-l-0 border-[var(--accent)] px-4 text-sm first:border-l",
            tab.id === current
              ? "bg-[var(--accent-100)] font-semibold text-[var(--accent-800)]"
              : "text-[var(--accent-700)] hover:bg-[var(--accent-100)]",
          )}
        >
          {tab.label}
        </ScopedLink>
      ))}
    </nav>
  );
}
