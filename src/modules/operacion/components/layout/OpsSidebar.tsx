"use client";

import { usePathname } from "next/navigation";
import { Brand } from "@/components/layout/Brand";
import { useAuth } from "@/lib/hooks/useAuth";
import { ROLE_LABELS } from "@/lib/utils/constants";
import { useOpsPermissions } from "../../hooks/useOpsPermissions";
import type { Role } from "@/types/session";
import { ScopedLink } from "./ScopedLink";

const ROLE_INITIALS: Record<Role, string> = {
  gestion_humana: "GH",
  lider: "LI",
  planeacion: "PL",
  agente: "AG",
};

// Menú propio del módulo: mismo lenguaje visual que el del portal de Junta Directiva, pero
// con sus propias entradas. Se copia el molde a propósito, no se comparte el componente.
// En el teléfono pasa a ser una barra arriba: es desde donde el agente mira su horario.
export function OpsSidebar() {
  const path = usePathname();
  const { session, logout } = useAuth();
  // Las entradas salen de la matriz de T-008: lo que el rol no puede ver no se lista.
  const { sections } = useOpsPermissions();

  return (
    <aside className="anim-in flex flex-wrap items-center justify-between gap-3 border-b border-[var(--divider)] px-4 py-3 md:sticky md:top-0 md:h-screen md:flex-col md:flex-nowrap md:items-stretch md:justify-start md:gap-7 md:border-b-0 md:border-r md:px-[18px] md:py-[26px]">
      <Brand />

      <nav className="order-last flex w-full gap-0.5 overflow-x-auto md:order-none md:w-auto md:flex-col md:overflow-visible">
        {sections.map((it, i) => {
          const on = path.startsWith(it.path);
          return (
            <ScopedLink
              key={it.key}
              href={it.path}
              className={`flex shrink-0 items-center gap-3 border-l-2 px-2.5 py-[9px] text-sm transition-colors hover:bg-[var(--accent-100)] ${
                on ? "border-[var(--accent)] bg-[var(--accent-100)] text-[var(--accent-800)]" : "border-transparent"
              }`}
            >
              <span className="hidden text-[10px] tabular-nums tracking-[.1em] text-[#76767a] md:inline">
                {String(i + 1).padStart(2, "0")}
              </span>
              {it.label}
            </ScopedLink>
          );
        })}
      </nav>

      {session && (
        <div className="flex items-center gap-2.5 md:mt-auto md:border-t md:border-[var(--divider)] md:px-2 md:py-3">
          <div className="font-heading grid h-[34px] w-[34px] place-items-center border border-[var(--accent)] font-semibold text-[var(--accent-700)]">
            {ROLE_INITIALS[session.role]}
          </div>
          <div className="flex flex-col">
            <span className="text-[13px] font-medium">{ROLE_LABELS[session.role]}</span>
            <button
              type="button"
              onClick={() => logout()}
              className="w-fit text-[11px] text-[var(--neutral-700)] hover:text-[var(--accent-700)]"
            >
              Cerrar sesión
            </button>
          </div>
        </div>
      )}
    </aside>
  );
}
