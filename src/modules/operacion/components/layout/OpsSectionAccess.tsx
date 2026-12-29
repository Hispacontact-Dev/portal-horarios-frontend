"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";

import { useOpsPermissions } from "../../hooks/useOpsPermissions";
import { OPS_SECTIONS } from "../../utils/sections";
import { OpsAccessDenied } from "./OpsAccessDenied";

/**
 * Guard de las sub-pestañas, en un solo lugar (T-008).
 *
 * Va dentro del layout del módulo, así que cubre las nueve sub-pestañas y las que vengan sin tocar
 * ningún `page.tsx`: la sección sale de la ruta, igual que el menú decide cuál está activa.
 *
 * Es conveniencia de UX, no autoridad —la cookie de sesión es editable por JavaScript y lo que de
 * verdad corta es el 403 del backend—, así que alcanza con no pintar la vista: sus hooks no se
 * montan y por lo tanto no pide nada.
 */
export function OpsSectionAccess({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { canRead } = useOpsPermissions();

  const section = OPS_SECTIONS.find(
    (it) => path === it.path || path.startsWith(`${it.path}/`),
  );

  // La ruta base del módulo no es ninguna sub-pestaña: el middleware ya la resolvió.
  if (section === undefined) return <>{children}</>;
  if (!canRead(section.key)) return <OpsAccessDenied section={section} />;

  return <>{children}</>;
}
