import { Suspense } from "react";

import { Spinner } from "@/components/ui/Spinner";
import { AgentesView } from "@ops/pages";

export default function AgentesPage() {
  // `AgentesView` lee los filtros de la URL con `useSearchParams`, que exige Suspense.
  return (
    <Suspense fallback={<Spinner />}>
      <AgentesView />
    </Suspense>
  );
}
