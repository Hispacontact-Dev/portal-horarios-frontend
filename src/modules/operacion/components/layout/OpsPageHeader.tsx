import type { ReactNode } from "react";

import type { OpsSection } from "../../utils/sections";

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

export function OpsPageHeader({ section, subsection, action }: OpsPageHeaderProps) {
  return (
    <header className="anim-up flex flex-wrap items-end justify-between gap-3">
      <div>
        <nav aria-label="Ruta de navegación">
          <ol className="flex items-center gap-2 text-[11px] uppercase tracking-[.12em] text-[var(--neutral-700)]">
            <li>Operación</li>
            <li aria-hidden="true">/</li>
            {subsection === undefined ? (
              <li aria-current="page" className="text-[var(--accent-700)]">
                {section.label}
              </li>
            ) : (
              <>
                <li>{section.label}</li>
                <li aria-hidden="true">/</li>
                <li aria-current="page" className="text-[var(--accent-700)]">
                  {subsection}
                </li>
              </>
            )}
          </ol>
        </nav>
        <h1 className="font-heading mt-0.5 text-[42px] font-semibold uppercase leading-none">
          {subsection ?? section.label}
        </h1>
      </div>

      {action}
    </header>
  );
}
