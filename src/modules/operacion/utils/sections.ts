import { ROUTE_PATHS } from "@/lib/utils/constants";

export type OpsSectionKey =
  | "agentes"
  | "actividades"
  | "campanas"
  | "turnos"
  | "descansos"
  | "programacion"
  | "cobertura"
  | "publicacion"
  | "historial"
  | "mi-horario";

/**
 * Las sub-pestañas que todavía muestran el placeholder con el estado de su llamada.
 *
 * `mi-horario` queda afuera porque es la primera con vista de verdad (`pages/MiHorarioView.tsx`):
 * no hay nada que sondear donde ya hay pantalla. Es lo que mantiene exhaustivos los mapas por
 * sección de la sonda y del auto-chequeo sin inventarles una entrada, y cada sub-pestaña que
 * estrene vista va a salir de este tipo igual.
 *
 * `campanas` nace con vista (T-028), así que entra directo por la misma puerta: los chequeos de
 * `/campanas` ya viven con los de `actividades`, que es de donde cuelga el catálogo.
 */
export type ProbeableSectionKey = Exclude<OpsSectionKey, "mi-horario" | "campanas">;

export interface OpsSection {
  key: OpsSectionKey;
  label: string;
  path: string;
}

function section(key: OpsSectionKey, label: string): OpsSection {
  return { key, label, path: `${ROUTE_PATHS.operacion}/${key}` };
}

// Fuente única de las sub-pestañas del módulo: de acá salen el menú, los breadcrumbs y los
// títulos de página. El orden es el del recorrido de trabajo, de maestros a resultado;
// `mi-horario` va al final porque no es parte de ese recorrido: es el portal del agente.
//
// `campanas` va detrás de `actividades` y no al principio, aunque la campaña sea el maestro del que
// cuelga todo lo demás: la primera entrada de esta lista es a la que aterriza el módulo
// (`src/middleware.ts` y `app/(ops)/operacion/page.tsx`), y mover ese aterrizaje a una pantalla de
// configuración es un cambio de comportamiento que T-028 no pide. Acá además queda al lado de
// Actividades, que es el otro pedazo de BL-03.
export const OPS_SECTIONS: OpsSection[] = [
  section("agentes", "Agentes"),
  section("actividades", "Actividades"),
  section("campanas", "Campañas"),
  section("turnos", "Turnos"),
  section("descansos", "Descansos"),
  section("programacion", "Programación"),
  section("cobertura", "Cobertura"),
  section("publicacion", "Publicación"),
  section("historial", "Historial"),
  section("mi-horario", "Mi horario"),
];

// Todo el módulo cuelga de un solo prefijo: con esto el middleware decide de quién es la
// ruta sin repetir el string.
export function isOpsRoute(pathname: string): boolean {
  const base = ROUTE_PATHS.operacion;
  return pathname === base || pathname.startsWith(`${base}/`);
}

export function opsSectionByKey(key: OpsSectionKey): OpsSection {
  const found = OPS_SECTIONS.find((it) => it.key === key);
  if (!found) throw new Error(`Sub-pestaña desconocida del módulo de operación: ${key}`);
  return found;
}

/**
 * Si la sub-pestaña trabaja sobre una campaña elegida (T-022).
 *
 * `mi-horario` es la única que no: es el portal del agente, que consulta lo suyo con
 * `GET /mi-horario` —el backend resuelve su campaña por la sesión— y nunca elige ninguna. De acá
 * sale si el selector del módulo se muestra y si hace falta pedir el catálogo de campañas; al rol
 * `agente` `GET /campanas` le contesta 403 (`require_ops_read`), así que pedirlo ahí sería pedir
 * un error.
 */
export function sectionUsesCampaign(key: OpsSectionKey): boolean {
  return key !== "mi-horario";
}

/**
 * La sub-pestaña a la que pertenece una ruta, o `null` si no es de ninguna.
 *
 * `null` es el caso de la base del módulo (`/operacion`), que no tiene pantalla propia: redirige a
 * la primera sub-pestaña. Sin sección no hay campaña que resolver.
 */
export function opsSectionOfPath(pathname: string): OpsSection | null {
  return (
    OPS_SECTIONS.find((it) => pathname === it.path || pathname.startsWith(`${it.path}/`)) ?? null
  );
}
