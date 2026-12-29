import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { OpsSectionAccess, OpsSidebar } from "@ops/components";
import { OpsDataProvider } from "@ops/store";
import { isOpsModuleEnabled } from "@ops/utils";

// Grupo de rutas propio: el módulo de operación trae su layout y su menú, así que no
// comparte el shell del portal de Junta Directiva.
export default function OperacionLayout({ children }: { children: ReactNode }) {
  if (!isOpsModuleEnabled()) notFound();

  return (
    // El estado de datos envuelve a todas las sub-pestañas: lo que carga una sigue estando cuando
    // se vuelve a ella desde otra, en vez de pedirse de nuevo (T-007).
    <OpsDataProvider>
      <div className="grid min-h-screen grid-cols-[232px_minmax(0,1fr)] bg-[var(--bg)] text-[var(--text)]">
        <OpsSidebar />
        {/* El menú queda por fuera del guard: una sub-pestaña sin permiso muestra su estado de
            acceso denegado, pero el chasis del módulo sigue en pie (T-008). */}
        <main className="flex min-w-0 flex-col gap-[22px] px-9 py-7">
          <OpsSectionAccess>{children}</OpsSectionAccess>
        </main>
      </div>
    </OpsDataProvider>
  );
}
