# AGENTS.md — Portal Horarios Frontend

## Proyecto
- Dashboard web en Next.js/TypeScript para que la Junta Directiva de Hispacontact consulte horarios, modalidad y disponibilidad del equipo de líderes y practicantes; Gestión Humana administra esos datos.
- Código de la app en `src/`: `app/` (rutas App Router; grupos `(auth)` y `(dashboard)`), `components/` (`ui/`, `layout/`, y componentes por dominio), `lib/api/` (cliente `fetch` + wrappers por dominio), `lib/hooks/` (hooks custom por dominio), `context/` (`AuthContext`), `types/` (tipos por dominio).
- `horarios` es la feature central del producto (ver `CONTEXT.md`); el backend ya expone los endpoints de Horarios y el frontend los consume en `src/lib/api/schedules.ts` y `src/lib/hooks/useWeekSchedule.ts`.

## Comandos
- Instalar: `npm install`
- Ejecutar en desarrollo: `npm run dev`
- Build de producción: `npm run build`
- Lint: `npm run lint`
- Tests: no hay tooling de testing configurado todavía (sin Jest/Vitest/Playwright/Testing Library); hasta que se agregue, `npm run lint` y `npm run build` son la verificación mínima obligatoria.

## Flujo de trabajo
Identificá en qué fase está el pedido y usá la skill correspondiente, aunque el usuario no la nombre:
- Idea nueva o funcionalidad sin partir → skill `backlog` (historias verticales de una línea).
- Una historia concreta a refinar o planear → skill `story` (criterios Dado/Cuando/Entonces + mini plan).
- Escribir o modificar código → skill `pair` (pasos chicos verificables con `npm run lint` + `npm run build` + chequeo manual en la ruta al final, de corrido hasta terminar).

Si no está claro en qué fase estás, preguntá antes de arrancar. Ninguna de las tres fases genera carpetas nuevas en `specs/`.

## Estilo y convenciones
- TypeScript estricto (`strict: true`); tipar explícitamente props, respuestas de API y hooks.
- Tailwind CSS para estilos; no agregues librerías de CSS-in-JS ni UI kits sin justificar.
- No agregues librerías de estado global ni de fetching remoto (React Query, Redux, SWR, Zustand, etc.) sin justificación explícita — el proyecto usa `fetch` nativo + hooks custom por dominio.
- Identificadores en inglés; rutas URL, copy visible al usuario y comentarios en español.

## Reglas
- Lee `docs/constitution.md` antes de tocar código. `specs/` es histórico de lo ya construido: consultalas si necesitás contexto, no hace falta crear specs nuevas.
- No modifiques archivos dentro de `specs/` salvo petición explícita.
- No agregues dependencias fuera de las ya fijadas en `package.json` sin justificarlo antes con el usuario, y no cambies los tipos de `src/types/` para acomodar la UI: reflejan el contrato del backend, no al revés.
- Si el cambio depende de un endpoint nuevo o modificado, revisá el código y el `AGENTS.md` del backend (`../Portal-Horarios-Backend/`) — el backend es la fuente de verdad de los datos. Sus `specs/` también son históricas: sirven de contexto, no de contrato.
- Verificá por pasos chicos antes de seguir: `npm run lint` + `npm run build` y el chequeo manual en la ruta afectada (ver skill `pair`). No hay runner de tests y no se agrega uno sin que lo decida el usuario.
- Todo dato de negocio (horarios, empleados, áreas, estados, usuarios, auditoría) llega del backend vía `src/lib/api/`; nada hardcodeado ni mockeado. Si un endpoint todavía no existe, reflejá el estado real (placeholder, loading, error) en vez de simular datos.
- Todas las llamadas HTTP pasan por el cliente de `src/lib/api/client.ts`, que arma el header `Authorization`, parsea `ApiError` y avisa cuando la sesión dejó de ser válida; nada de `fetch` suelto en componentes o páginas.
- Lo único que el frontend persiste por su cuenta es la sesión, vía `src/lib/session/`; no inventes otro almacenamiento local ni estado global paralelo.
- Sin lógica de negocio ni fetching en `src/app/` ni en componentes de presentación: la página orquesta, la lógica vive en `lib/api` y `lib/hooks`.

## Al terminar cualquier tarea
- Ejecuta `npm run lint` y `npm run build` y confirma en tu respuesta que ambos pasan sin errores.

## Flujo agéntico (Jira → rama → revisión)
- Jira (proyecto `SCRUM`, sitio `marinstvvnn.atlassian.net`) es el backlog. El servidor MCP de Atlassian está en `.mcp.json`; la primera vez pide iniciar sesión (OAuth). Los agentes **mueven el estado** de la tarea en la que trabajan: `En curso` al crear la rama, `En pruebas` al verificar, `En revisión` con el PR abierto y `Finalizado` cuando el usuario mergeó (reglas en `/tarea`). Al empezar una tarea también pasan a `Finalizado` las del sprint activo que estén `En revisión` con todos sus PR mergeados; ninguna otra se toca. Comentar o editar tareas sigue siendo a pedido del usuario.
- `/backlog [BL-NN]`: lista lo pendiente del frontend y recomienda cuál tomar.
- `/tarea SCRUM-N` (o `T-0NN`): lee la tarea, aplica `story`, muestra el plan y, **sin esperar aprobación**, crea la rama `feature/SCRUM-N-…`, implementa con `pair` en lote, se autorrevisa abre el PR y entrega resumen y verificación manual pendiente. Las paradas obligatorias de `pair` siguen vigentes.
- `/revisar-rama [base]`: corre `scripts/check-ops-rules.sh`, `npm run lint` y `npm run build`, y lanza revisores en paralelo (`revisor-arquitectura`, `revisor-contrato-api`, `revisor-ui`) sobre el diff, incluido lo no commiteado. Solo informa.
- Los agentes **commitean** cada unidad lógica en la rama de la tarea, nunca en `main` (reglas en la sección 5 de `pair`). Al terminar suben la rama y abren el PR. **No mergean ni instalan paquetes**: el merge lo hace el usuario al revisar el PR.
- **Frontend y backend van juntos**: antes de la pantalla se comprueba en el código del backend que exista cada endpoint y campo; lo que falte se hace en la misma tarea, primero en `../Portal-Horarios-Backend/` y con el mismo nombre de rama.
- Los PR van encadenados: la base de cada uno es la rama de la que salió. Se mergean de abajo hacia arriba, con merge commit y borrando la rama, para que GitHub pase el siguiente a la nueva base.
- En CI, `.github/workflows/revision-rama.yml` corre lint, build, las reglas de T-001 y una revisión con Claude en cada PR (requiere el secreto `CLAUDE_CODE_OAUTH_TOKEN` y la app de Claude instalada en el repo).
- Reglas por carpeta: `src/app/CLAUDE.md`, `src/lib/api/CLAUDE.md`.
- Referencias versionadas para la revisión: `docs/constitution.md`, `backlog/CONVENCIONES-T001.md`, `backlog/ANEXO-A-T005-CONTRATO-API.md`.
