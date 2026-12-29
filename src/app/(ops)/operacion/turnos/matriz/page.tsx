import { TurnosMatrizView } from "@ops/pages";

export default function TurnosMatrizPage() {
  // Sin `Suspense`: a diferencia de la biblioteca, esta pantalla no lee filtros de la URL. La semana
  // la resuelve `useWeekNavigation` después de montar.
  return <TurnosMatrizView />;
}
