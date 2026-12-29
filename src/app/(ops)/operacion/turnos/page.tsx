import { Suspense } from "react";

import { Spinner } from "@/components/ui/Spinner";
import { TurnosView } from "@ops/pages";

export default function TurnosPage() {
  // `TurnosView` lee sus filtros de la URL con `useSearchParams`, que exige Suspense.
  return (
    <Suspense fallback={<Spinner />}>
      <TurnosView />
    </Suspense>
  );
}
