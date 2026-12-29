import type { Role } from "@/types/session";
import type { UserRole } from "@/types/user";
import { ROLE_LABELS, ROUTE_PATHS } from "@/lib/utils/constants";

export function canonicalRole(role: UserRole): Role {
  if (role === "admin") return "gestion_humana";
  return role;
}

export function roleLabel(role: UserRole): string {
  return ROLE_LABELS[canonicalRole(role)];
}

// Los roles que viven en el módulo de operación y no tienen pantalla en el portal de Junta
// Directiva. Es la fuente única de "cuál es la casa del rol": el middleware la usa para las
// dos direcciones de la segregación.
const OPS_HOME_ROLES: Role[] = ["planeacion", "agente"];

// Pantalla de entrada de cada rol: Planeación y Agente trabajan en el módulo de operación,
// los roles del portal de Junta Directiva en el dashboard.
export function landingPathForRole(role: Role): string {
  return OPS_HOME_ROLES.includes(role) ? ROUTE_PATHS.operacion : ROUTE_PATHS.dashboard;
}
