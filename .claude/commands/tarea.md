---
description: Toma una tarea de Jira de punta a punta en una rama nueva — plan a la vista, implementación por pasos verificables, revisión de la rama y resumen. Commitea, sube la rama y abre el PR; no mergea.
argument-hint: "SCRUM-N | T-0NN"
allowed-tools: Read, Write, Edit, Grep, Glob, Bash, Agent, mcp__atlassian__getJiraIssue, mcp__atlassian__searchJiraIssuesUsingJql, mcp__atlassian__listJiraIssueComments
---

Tarea pedida: $ARGUMENTS

Flujo autónomo de punta a punta: mostrás el plan y seguís hasta dejar el PR abierto. No esperás aprobación del plan ni de cada paso; solo te frenan las paradas obligatorias de abajo.

## Estado en Jira

Mové la tarea a medida que avanza, con `transitionJiraIssue` y el nombre del estado en `targetStatus`:

| Cuándo | Estado |
|---|---|
| Creás la rama | `En curso` |
| El código está completo y empezás la verificación y la revisión de la rama | `En pruebas` |
| El PR está abierto (los dos, si tocó ambos repos) | `En revisión` |
| El usuario mergeó todos los PR de la tarea | `Finalizado` |

- `Finalizado` depende del merge, que hace el usuario: comprobalo con `gh pr view`, nunca lo des por hecho. Al empezar una tarea, revisá las que estén `En revisión` en el sprint activo y pasá a `Finalizado` las que ya tengan todos sus PR mergeados.
- Si la verificación falla o el usuario pide cambios, volvé a `En curso`. Si quedás bloqueado, dejá el estado como está y avisá.
- No muevas hacia atrás una tarea que el usuario ya puso en un estado más avanzado, ni toques tareas que no sean la que estás trabajando, salvo el paso a `Finalizado` de arriba.
- Solo se cambia el estado: los comentarios y las ediciones de la tarea siguen siendo a pedido.
- Si la transición falla o está denegada, seguí con el trabajo y decilo al entregar.

## 1. Entender (sin tocar código)

1. Delegá en el subagente `jira-planner` con la tarea. Si dice que está bloqueada por una tarea abierta, pará y decíselo al usuario. Si es solo de backend, hacela en `../Portal-Horarios-Backend/` con el `/tarea` de ese repo.
2. Corré `git status`. Si hay cambios sin guardar, no los toques ni los incluyas en tus commits, y mencionalos al final. Pará solo si están en un archivo que la tarea necesita editar.
3. Aplicá la skill `story` con el brief: criterios Dado/Cuando/Entonces (máx. 3), mini plan (máx. 5 bullets) y "Fuera de alcance". Si el brief tiene **huecos**, resolvé los fáciles de deshacer con lo más simple y anotalo; preguntá los que cambian contrato, datos guardados, permisos o una pregunta abierta de producto.
4. **Mostrá el plan y seguí.** La tarea de Jira ya es el acuerdo de criterios que pide la constitución.

## 2. Contrato primero (frontend y backend juntos)

Antes de escribir una pantalla, listá los endpoints y campos que la tarea necesita y comprobá cada uno en el código del backend (`src/api/routes/`, `src/schemas/`, `src/services/`), no solo en el documento del contrato. Si falta algo:

- **Se hace en esta misma tarea y antes que la pantalla**, en `../Portal-Horarios-Backend/`, siguiendo su `AGENTS.md` (test-first, solo los tests afectados, `use_test_db`), en una rama con el mismo nombre que la del frontend y con su commit.
- Agregá lo nuevo al acuerdo `backlog/ACUERDO-T005-CONTRATO-OPERACION.md` del backend.
- Agregar una ruta o un campo opcional no requiere permiso. Cambiar o quitar algo que ya existe sí: pará y preguntá.

## 3. Rama

`git switch -c feature/SCRUM-N-<slug-corto-en-minusculas>` desde la rama actual del usuario. Nunca trabajes sobre `main`.

## 4. Implementar (skill `pair`, en lote)

- Armá la lista de pasos con su verificación (automática: `npm run lint` + `npm run build`; manual: ruta + acción + resultado esperado) y seguí **sin esperar aprobación**. Mostrala en el resumen final.
- Un ciclo completo por paso (declarar el criterio → código mínimo → `npm run lint` y `npm run build` con la salida real), uno tras otro.
- Todo el código nuevo del módulo de agentes va bajo `ops/` (regla de no intrusión). Corré `bash scripts/check-ops-rules.sh` antes de cerrar.
- No agregues dependencias, no instales paquetes, no agregues un runner de tests: lo decide el usuario.
- **Pará de inmediato y preguntá** si: falta una decisión cara de deshacer (contrato, datos guardados, permisos); hay que editar un archivo fuera de `ops/` que no esté en la lista de excepciones de T-001; `lint` o `build` siguen fallando tras dos intentos; hay que cambiar o quitar algo del contrato que ya existe; el cambio toca una pregunta abierta (C-04, C-06, C-07, C-13, C-16).
- Commiteá cada unidad lógica según la sección 5 de `pair`: archivos por nombre, mensaje en español, nunca en `main`.
- Mové la tarea en Jira según "Estado en Jira". No la comentes ni la edites, salvo que el usuario lo pida.
- No podés abrir el navegador: la verificación manual la describís con precisión y la hace el usuario. No la declares verificada.

## 5. Revisar la propia rama

Pasá la tarea a `En pruebas`. Ejecutá el procedimiento de `/revisar-rama` sobre lo hecho. Si hay hallazgos **bloqueantes**, corregilos (una sola pasada), volvé a correr `npm run lint` y `npm run build` y commiteá el arreglo. Lo `importante` y `menor` se reportan, no se arreglan sin pedido.

## 6. Subir y abrir el PR

- `git push -u origin <rama>` y `gh pr create` con base en la rama de la que salió (la tarea anterior si todavía no se mergeó, no `main`). Si la tarea tocó los dos repos, un PR en cada uno, enlazados entre sí, y decí cuál se mergea primero (el backend).
- El PR dispara la revisión con Claude en GitHub (`.github/workflows/revision-rama.yml`). **El merge lo hace siempre el usuario.**
- Si el push está denegado, no busques otra vía: dejá los commits listos y avisá.

## 7. Entregar

Respondé corto, en este orden:
- Qué cambió (2–4 líneas) y la rama.
- `npm run lint` y `npm run build`: resultado exacto de cada uno.
- Verificación manual pendiente para el usuario (ruta → acción → resultado esperado).
- Hallazgos de la revisión que quedan abiertos.
- Decisiones que tomaste por tu cuenta.
- Estado en el que quedó la tarea en Jira.
- Enlace a cada PR, commits hechos y lo que quedó sin commitear, si hay algo.
