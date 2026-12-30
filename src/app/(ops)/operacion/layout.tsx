import { Suspense, type ReactNode } from "react";
import { notFound } from "next/navigation";
import { Spinner } from "@/components/ui/Spinner";
import { OpsSectionAccess, OpsSidebar } from "@ops/components";
import { OpsCampaignProvider, OpsDataProvider } from "@ops/store";
import { isOpsModuleEnabled } from "@ops/utils";

// Grupo de rutas propio: el módulo de operación trae su layout y su menú, así que no
// comparte el shell del portal de Junta Directiva.
export default function OperacionLayout({ children }: { children: ReactNode }) {
  if (!isOpsModuleEnabled()) notFound();

  return (
    // El estado de datos envuelve a todas las sub-pestañas: lo que carga una sigue estando cuando
    // se vuelve a ella desde otra, en vez de pedirse de nuevo (T-007).
    <OpsDataProvider>
      <div className="grid min-h-screen grid-cols-1 grid-rows-[auto_minmax(0,1fr)] bg-[var(--bg)] text-[var(--text)] md:grid-cols-[232px_minmax(0,1fr)] md:grid-rows-1">
        <OpsSidebar />
        {/* El menú queda por fuera del guard: una sub-pestaña sin permiso muestra su estado de
            acceso denegado, pero el chasis del módulo sigue en pie (T-008). */}
        <main className="flex min-w-0 flex-col gap-[22px] px-4 py-5 md:px-9 md:py-7">
          {/* La campaña activa envuelve a las sub-pestañas, no a cada vista: es el alcance del
              módulo entero, así que elegirla una vez vale para todas (T-022). El Suspense lo exige
              `useSearchParams`, que es de donde el proveedor lee la elección: el fallback es el
              mismo spinner que ya usaba la sub-pestaña de Agentes por el mismo motivo. */}
          <Suspense fallback={<Spinner />}>
            <OpsCampaignProvider>
              <OpsSectionAccess>{children}</OpsSectionAccess>
            </OpsCampaignProvider>
          </Suspense>
        </main>
      </div>
    </OpsDataProvider>
  );
}
