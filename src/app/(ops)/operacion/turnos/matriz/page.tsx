import { TurnosMatrizView } from "@ops/pages";

export default function TurnosMatrizPage() {
  // La semana sale de la URL, y el `Suspense` que eso exige ya lo pone el layout del módulo.
  return <TurnosMatrizView />;
}
