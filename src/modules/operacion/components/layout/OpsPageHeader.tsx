import Link from "next/link";
import type { ReactNode } from "react";

import type { OpsSection } from "../../utils/sections";
import { OpsCampaignSelector } from "./OpsCampaignSelector";

interface OpsPageHeaderProps {
  section: OpsSection;
  /**
   * La pantalla dentro de la sub-pestaña, para las rutas anidadas (T-038 cuelga de Turnos).
   *
   * Cuando viaja, titula la página y la sub-pestaña pasa a ser un paso del camino: así el menú sigue
   * marcando Turnos —la ruta empieza con su prefijo— sin que las dos pantallas compartan el mismo
   * título de nivel uno, que es lo que haría imposible saber cuál se está mirando.
   */
  subsection?: string;
  /**
   * La acción principal de la sub-pestaña, a la derecha del título (p. ej. "Nuevo agente").
   *
   * Opcional: las sub-pestañas de solo lectura no pasan nada y el encabezado queda igual que antes.
   * Quién puede verla lo decide quien la pasa, con la matriz de permisos de T-008; este componente
   * solo la ubica.
   */
  action?: ReactNode;
}

/**
 * El encabezado de una sub-pestaña: el título, la campaña activa y la acción principal.
 *
 * **Todo en una línea**, para que la pantalla empiece por su contenido. La campaña va acá y no en una
 * fila propia porque es parte de qué se está mirando: "Programación de Soporte Claro".
 */
export function OpsPageHeader({ section, subsection, action }: OpsPageHeaderProps) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <div>
          {/* El camino solo cuando hay uno: "Operación / Agentes" encima de "Agentes" no decía nada. */}
          {subsection !== undefined && (
            <nav
              aria-label="Ruta de navegación"
              className="text-[11px] uppercase tracking-[.12em] text-[var(--neutral-700)]"
            >
              <Link href={section.path} className="hover:text-[var(--accent-700)]">
                {section.label}
              </Link>{" "}
              <span aria-hidden="true">/</span>
            </nav>
          )}
          <h1 className="font-heading text-[28px] font-semibold uppercase leading-none">
            {subsection ?? section.label}
          </h1>
        </div>
        <OpsCampaignSelector />
      </div>

      {action}
    </header>
  );
}
