import type { Role } from "@/types/session";

import { OPS_SECTIONS, type OpsSection, type OpsSectionKey } from "./sections";

export type OpsCapability = "read" | "write";

/**
 * Matriz de permisos del módulo (T-008): por rol, qué sub-pestañas ve y en cuáles edita.
 *
 * Una sección ausente es "no la ve"; `read` es verla sin poder cambiar nada. Se escribe entera, rol
 * por rol, en vez de derivar "el líder lee todo": derivarlo haría que cada sub-pestaña nueva se le
 * abriera sola, y la del agente no es suya.
 *
 * Es conveniencia de UX, **no autoridad**. La cookie de sesión es legible y editable por JavaScript
 * (así se arma el header `Authorization`), así que lo que de verdad corta es el 403 de
 * `require_ops_read` / `require_ops_write` del backend.
 */
const OPS_PERMISSIONS: Record<Role, Partial<Record<OpsSectionKey, OpsCapability>>> = {
  // Planeación edita el módulo entero. Cobertura e Historial quedan en `read` porque no tienen
  // endpoint de escritura: no los edita nadie, tampoco ella.
  planeacion: {
    agentes: "write",
    actividades: "write",
    campanas: "write",
    turnos: "write",
    descansos: "write",
    programacion: "write",
    publicacion: "write",
    cobertura: "read",
    historial: "read",
  },
  // El Líder consulta todo el módulo: sin filtro por campaña y sin una sola escritura.
  lider: {
    agentes: "read",
    actividades: "read",
    campanas: "read",
    turnos: "read",
    descansos: "read",
    programacion: "read",
    cobertura: "read",
    publicacion: "read",
    historial: "read",
  },
  // El Agente ve solo su horario publicado (módulo 8 del brief), y nada del trabajo de
  // Planeación. Es `read` y no `write` porque no hay nada que editar: consulta lo publicado.
  agente: { "mi-horario": "read" },
  // Gestión Humana y Junta Directiva trabajan en el portal de Junta: el módulo no es suyo.
  gestion_humana: {},
};

export function canReadOpsSection(role: Role, key: OpsSectionKey): boolean {
  return OPS_PERMISSIONS[role][key] !== undefined;
}

export function canWriteOpsSection(role: Role, key: OpsSectionKey): boolean {
  return OPS_PERMISSIONS[role][key] === "write";
}

// Las sub-pestañas que el rol ve, en el orden de `OPS_SECTIONS`: de acá sale el menú y el
// aterrizaje del middleware. Vacío significa que el módulo no es de ese rol.
export function opsSectionsForRole(role: Role): OpsSection[] {
  return OPS_SECTIONS.filter((it) => canReadOpsSection(role, it.key));
}
