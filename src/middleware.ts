import { NextResponse, type NextRequest } from "next/server";
import { NEXT_QUERY_PARAM, SESSION_COOKIE_NAME } from "@/lib/session/constants";
import { isOpsRoute, opsSectionsForRole } from "@ops/utils";
import { ROUTE_PATHS } from "@/lib/utils/constants";
import { landingPathForRole } from "@/lib/utils/role";
import type { Session } from "@/types/session";

function readSessionFromRequest(request: NextRequest): Session | null {
  const raw = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Session;
  } catch {
    return null;
  }
}

// Rutas protegidas que no terminan en "/nuevo" — ver specs/005-horarios/plan.md Decisión técnica 6.
const EDIT_ONLY_PREFIXES = ["/horarios/administrar"];

// Pantalla de entrada efectiva de una sesión: `landingPathForRole` dice de qué producto es el
// rol, y acá se resuelve en qué sub-pestaña cae dentro del módulo de operación — la primera que
// la matriz de T-008 le permite ver, que no es la misma para Planeación que para un Agente.
function landingPathFor(session: Session): string {
  const home = landingPathForRole(session.role);
  if (home !== ROUTE_PATHS.operacion) return home;

  const [first] = opsSectionsForRole(session.role);
  return first?.path ?? home;
}

export function isEditOnlyRoute(pathname: string): boolean {
  const segments = pathname.split("/").filter(Boolean);
  if (segments[segments.length - 1] === "nuevo") return true;
  return EDIT_ONLY_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export function middleware(request: NextRequest) {
  const session = readSessionFromRequest(request);
  const { pathname } = request.nextUrl;
  const isLoginPage = pathname === "/login";

  if (isLoginPage) {
    if (session) {
      return NextResponse.redirect(new URL(landingPathFor(session), request.url));
    }
    return NextResponse.next();
  }

  if (!session) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set(NEXT_QUERY_PARAM, pathname);
    return NextResponse.redirect(loginUrl);
  }

  // Segregación de módulos, en las dos direcciones. Ya no es una simetría: desde T-008 el Líder
  // consulta el módulo de operación **y** tiene su portal de Junta Directiva, así que cada
  // dirección pregunta por lo suyo. Sigue siendo conveniencia de UX; la autoridad es el 403 del
  // backend.
  const sections = opsSectionsForRole(session.role);

  // 1. Al módulo entra quien tiene al menos una sub-pestaña en la matriz.
  if (isOpsRoute(pathname) && sections.length === 0) {
    return NextResponse.redirect(new URL(landingPathFor(session), request.url));
  }

  // 2. Quien vive solo en el módulo no tiene pantalla en el portal de Junta.
  if (!isOpsRoute(pathname) && landingPathForRole(session.role) === ROUTE_PATHS.operacion) {
    return NextResponse.redirect(new URL(landingPathFor(session), request.url));
  }

  // 3. La ruta base del módulo no tiene pantalla propia: aterriza en la primera sub-pestaña que
  //    el rol puede ver. Dentro, la sub-pestaña que no le corresponde no se redirige: muestra el
  //    estado de acceso denegado, que es la decisión de T-008.
  //    Va por `sections` y no por `landingPathFor`: la casa del Líder es el dashboard, y eso le
  //    devolvería al portal cuando eligió Operaciones en el login.
  if (pathname === ROUTE_PATHS.operacion && sections.length > 0) {
    return NextResponse.redirect(new URL(sections[0].path, request.url));
  }

  if (session.role === "lider" && isEditOnlyRoute(pathname)) {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  return NextResponse.next();
}

export const config = {
  // Los assets estáticos de public/ (el logo) quedan fuera del matcher: si no, el
  // middleware los redirige a /login y el logo no carga en la propia pantalla de login.
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|logo-hispacontact.svg).*)"],
};
