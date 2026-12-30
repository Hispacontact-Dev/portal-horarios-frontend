"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ComponentProps, MouseEvent } from "react";

// Lo que se está mirando y vale en cualquier sub-pestaña: pasar de Descansos a Programación no tiene
// que volver a pedir la campaña ni la semana. Los filtros de cada una no viajan.
const SCOPE_PARAMS = ["campana", "semana"];

/** La ruta con la campaña y la semana de la URL actual. Se lee al tocar, no en el render. */
function withScope(path: string): string {
  const current = new URLSearchParams(window.location.search);
  const next = new URLSearchParams();
  for (const key of SCOPE_PARAMS) {
    const value = current.get(key);
    if (value !== null) next.set(key, value);
  }
  const query = next.toString();
  if (query === "") return path;
  // El destino puede traer su propio filtro.
  return `${path}${path.includes("?") ? "&" : "?"}${query}`;
}

/** Si el clic pide otra pestaña o ventana: eso lo resuelve el navegador. */
function opensElsewhere(event: MouseEvent): boolean {
  return event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0;
}

/** Un enlace entre pantallas del módulo, que conserva la campaña y la semana que se están mirando. */
export function ScopedLink({
  href,
  ...props
}: Omit<ComponentProps<typeof Link>, "href" | "onClick"> & { href: string }) {
  const router = useRouter();
  return (
    <Link
      {...props}
      href={href}
      onClick={(event) => {
        if (opensElsewhere(event)) return;
        event.preventDefault();
        router.push(withScope(href));
      }}
    />
  );
}
