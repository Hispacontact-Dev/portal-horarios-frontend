"use client";

import type { PageRange } from "../../utils/agentsTable";

/**
 * El pie de la lista de agentes: qué tramo se está viendo del total y cómo moverse (T-013).
 *
 * El conteo va siempre, aunque haya una sola página: es el dato que la tarea pide ("conteo total") y
 * lo que le dice a Planeación cuántos agentes tiene la campaña. Los botones, en cambio, solo
 * aparecen cuando hay a dónde ir.
 *
 * Es del módulo y no de `components/ui/`: extraer una paginación compartida significaría tocar el
 * chasis del portal de Junta y verificar sus rutas, que es un refactor con su propio PR
 * (T-001 §1.2 y C-19).
 */
interface AgentsPaginationProps {
  page: number;
  pageCount: number;
  /** Agentes en la lista completa, no en la página. */
  total: number;
  range: PageRange;
  onGoToPage: (page: number) => void;
}

const BUTTON_CLASS =
  "text-[13px] font-medium text-[var(--accent-700)] hover:underline disabled:opacity-45 disabled:hover:no-underline";

export function AgentsPagination({
  page,
  pageCount,
  total,
  range,
  onGoToPage,
}: AgentsPaginationProps) {
  return (
    <nav
      aria-label="Paginación de la lista de agentes"
      className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--divider)] pt-3"
    >
      {/* Región live: cambiar de página no mueve el foco de los botones, así que el lector de
          pantalla se enteraría del cambio solo por acá. */}
      <p aria-live="polite" className="text-[13px] text-[var(--neutral-700)]">
        {range.from}–{range.to} de {total} {total === 1 ? "agente" : "agentes"}
      </p>

      {pageCount > 1 && (
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => onGoToPage(page - 1)}
            disabled={page <= 1}
            className={BUTTON_CLASS}
          >
            Anterior
          </button>
          <span className="text-[13px] text-[var(--neutral-700)]">
            Página {page} de {pageCount}
          </span>
          <button
            type="button"
            onClick={() => onGoToPage(page + 1)}
            disabled={page >= pageCount}
            className={BUTTON_CLASS}
          >
            Siguiente
          </button>
        </div>
      )}
    </nav>
  );
}
