import { Suspense } from "react";

import { Spinner } from "@/components/ui/Spinner";
import { ActividadesView } from "@ops/pages";

export default function ActividadesPage() {
  // `ActividadesView` lee sus filtros de la URL con `useSearchParams`, que exige Suspense.
  return (
    <Suspense fallback={<Spinner />}>
      <ActividadesView />
    </Suspense>
  );
}
