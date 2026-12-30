import type { Role } from "@/types/session";
import { ROUTE_PATHS } from "@/lib/utils/constants";
import { landingPathForRole } from "@/lib/utils/role";

// Los dos accesos del login. Es solo presentación y pantalla de llegada: hay un único endpoint
// de autenticación y quién entra a qué lo siguen decidiendo el rol, el middleware y el backend.
export type LoginModule = "gestion_humana" | "operacion";

export interface LoginModuleCopy {
  label: string;
  tagline: string;
  audience: string;
  submitLabel: string;
  openingMessage: string;
  helpText: string;
}

export const LOGIN_MODULE_ORDER: LoginModule[] = ["gestion_humana", "operacion"];

export const LOGIN_MODULE_COPY: Record<LoginModule, LoginModuleCopy> = {
  gestion_humana: {
    label: "Gestión Humana",
    tagline: "La semana del equipo: horarios, modalidad y novedades.",
    audience: "Para Gestión Humana, Junta Directiva y líderes.",
    submitLabel: "Entrar al portal",
    openingMessage: "Abriendo la semana del equipo…",
    helpText: "¿Problemas para entrar? Contacta a Recursos Humanos",
  },
  operacion: {
    label: "Operaciones",
    tagline: "El día de cada campaña, media hora a media hora.",
    audience: "Para Planeación y agentes.",
    submitLabel: "Entrar a Operaciones",
    openingMessage: "Abriendo la programación del día…",
    helpText: "¿Problemas para entrar? Contacta a Planeación",
  },
};

const MODULE_HOME: Record<LoginModule, string> = {
  gestion_humana: ROUTE_PATHS.dashboard,
  operacion: ROUTE_PATHS.operacion,
};

// Mismo flag que `isOpsModuleEnabled`. Se lee acá porque el portal no puede importar del módulo
// (frontera de T-003): con el módulo apagado su acceso llevaría a un 404, así que no se ofrece.
export function isOperacionAccessEnabled(): boolean {
  return process.env.NEXT_PUBLIC_OPS_ENABLED === "true";
}

function moduleOfPath(path: string): LoginModule {
  const { operacion } = ROUTE_PATHS;
  return path === operacion || path.startsWith(`${operacion}/`) ? "operacion" : "gestion_humana";
}

/** El acceso con el que abre el login: el de la pantalla a la que la persona quería llegar. */
export function initialLoginModule(next: string | null): LoginModule {
  if (next === null || !isOperacionAccessEnabled()) return "gestion_humana";
  return moduleOfPath(next);
}

// `next` lo escribe cualquiera en la URL: solo vale una ruta interna. "/" es la raíz, que no es
// una pantalla sino la redirección al login.
function isInternalPath(path: string): boolean {
  return /^\/[^/\\]/.test(path);
}

/** A dónde va la persona al entrar: su pantalla previa si es del acceso elegido, o su inicio. */
export function destinationAfterLogin(module: LoginModule, next: string | null): string {
  if (next !== null && isInternalPath(next) && moduleOfPath(next) === module) return next;
  return MODULE_HOME[module];
}

/**
 * El otro acceso, cuando el rol no tiene pantalla en el elegido; `null` si eligió bien.
 *
 * No bloquea nada: el middleware igual la lleva a su módulo. Sirve para avisarle.
 */
export function redirectedModule(module: LoginModule, role: Role): LoginModule | null {
  // Con el módulo apagado no hay a dónde llevarla, así que no se le promete.
  if (!isOperacionAccessEnabled()) return null;

  const livesInOperacion = landingPathForRole(role) === ROUTE_PATHS.operacion;
  if (module === "gestion_humana") return livesInOperacion ? "operacion" : null;
  // El Líder tiene su portal y además consulta el módulo de operación.
  return livesInOperacion || role === "lider" ? null : "gestion_humana";
}
