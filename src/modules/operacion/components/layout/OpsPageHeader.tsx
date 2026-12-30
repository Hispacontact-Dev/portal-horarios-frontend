import type { ReactNode } from "react";

import type { OpsSection } from "../../utils/sections";
import { OpsCampaignSelector } from "./OpsCampaignSelector";

interface OpsPageHeaderProps {
  section: OpsSection;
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
export function OpsPageHeader({ section, action }: OpsPageHeaderProps) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <h1 className="font-heading text-[28px] font-semibold uppercase leading-none">
          {section.label}
        </h1>
        <OpsCampaignSelector />
      </div>

      {action}
    </header>
  );
}
