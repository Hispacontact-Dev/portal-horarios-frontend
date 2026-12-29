"use client";

import { useAuth } from "@/lib/hooks/useAuth";
import { ROLE_LABELS } from "@/lib/utils/constants";

import { OpsPageHeader } from "./OpsPageHeader";
import type { OpsSection } from "../../utils/sections";

interface OpsAccessDeniedProps {
  section: OpsSection;
}

/**
 * Estado de una sub-pestaña que el rol no puede ver (T-008).
 *
 * Mantiene el chasis y el encabezado a propósito: la sub-pestaña existe y la ruta funciona, lo que
 * falta es el permiso. Devolver un 404 o una pantalla vacía haría parecer que está rota. El menú no
 * se toca porque lo pinta el layout, que queda por fuera de este estado.
 */
export function OpsAccessDenied({ section }: OpsAccessDeniedProps) {
  const { session } = useAuth();
  const roleLabel = session === null ? null : ROLE_LABELS[session.role];

  return (
    <div className="flex flex-col gap-[22px]">
      <OpsPageHeader section={section} />
      <section className="panel anim-up px-[22px] py-5" style={{ animationDelay: ".1s" }}>
        <div role="status" className="flex flex-col items-center gap-1 py-9 text-center">
          <p className="font-heading text-[15px] font-semibold uppercase tracking-[.08em]">
            Sin acceso
          </p>
          <p className="text-[13px] text-[var(--neutral-700)]">
            {roleLabel === null
              ? `No tenés permiso para ver ${section.label}.`
              : `No tenés permiso para ver ${section.label}: no es parte del acceso del rol ${roleLabel}.`}
          </p>
        </div>
      </section>
    </div>
  );
}
