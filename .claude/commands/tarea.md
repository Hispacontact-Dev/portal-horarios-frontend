---
description: Toma una tarea de Jira de punta a punta en una rama nueva — plan a la vista, implementación por pasos verificables, revisión de la rama y resumen. Commitea en la rama de la tarea; no pushea.
argument-hint: "SCRUM-N | T-0NN"
allowed-tools: Read, Write, Edit, Grep, Glob, Bash, Agent, mcp__atlassian__getJiraIssue, mcp__atlassian__searchJiraIssuesUsingJql, mcp__atlassian__listJiraIssueComments
---

Tarea pedida: $ARGUMENTS

Flujo autónomo de punta a punta: mostrás el plan y seguís hasta dejar la rama commiteada. No esperás aprobación del plan ni de cada paso; solo te frenan las paradas obligatorias de abajo.

## 1. Entender (sin tocar código)

1. Delegá en el subagente `jira-planner` con la tarea. Si dice que es solo de backend o que está bloqueada por una tarea abierta, pará y decíselo al usuario.
2. Corré `git status`. Si hay cambios sin guardar, no los toques ni los incluyas en tus commits, y mencionalos al final. Pará solo si están en un archivo que la tarea necesita editar.
3. Aplicá la skill `story` con el brief: criterios Dado/Cuando/Entonces (máx. 3), mini plan (máx. 5 bullets) y "Fuera de alcance". Si el brief tiene **huecos**, resolvé los fáciles de deshacer con lo más simple y anotalo; preguntá los que cambian contrato, datos guardados, permisos o una pregunta abierta de producto.
4. **Mostrá el plan y seguí.** La tarea de Jira ya es el acuerdo de criterios que pide la constitución.

## 2. Rama

`git switch -c feature/SCRUM-N-<slug-corto-en-minusculas>` desde la rama actual del usuario. Nunca trabajes sobre `main`.

## 3. Implementar (skill `pair`, en lote)

- Armá la lista de pasos con su verificación (automática: `npm run lint` + `npm run build`; manual: ruta + acción + resultado esperado) y seguí **sin esperar aprobación**. Mostrala en el resumen final.
- Un ciclo completo por paso (declarar el criterio → código mínimo → `npm run lint` y `npm run build` con la salida real), uno tras otro.
- Todo el código nuevo del módulo de agentes va bajo `ops/` (regla de no intrusión). Corré `bash scripts/check-ops-rules.sh` antes de cerrar.
- No agregues dependencias, no instales paquetes, no agregues un runner de tests: lo decide el usuario.
- **Pará de inmediato y preguntá** si: falta una decisión cara de deshacer (contrato, datos guardados, permisos); hay que editar un archivo fuera de `ops/` que no esté en la lista de excepciones de T-001; `lint` o `build` siguen fallando tras dos intentos; el endpoint que necesitás no existe en el backend (reflejá el estado real, no simules datos); el cambio toca una pregunta abierta (C-04, C-06, C-07, C-13, C-16).
- Commiteá cada unidad lógica según la sección 5 de `pair`: archivos por nombre, mensaje en español, nunca en `main`.
- No pushees, no transiciones ni comentes la tarea en Jira, salvo que el usuario lo pida.
- No podés abrir el navegador: la verificación manual la describís con precisión y la hace el usuario. No la declares verificada.

## 4. Revisar la propia rama

Ejecutá el procedimiento de `/revisar-rama` sobre lo hecho. Si hay hallazgos **bloqueantes**, corregilos (una sola pasada), volvé a correr `npm run lint` y `npm run build` y commiteá el arreglo. Lo `importante` y `menor` se reportan, no se arreglan sin pedido.

## 5. Entregar

Respondé corto, en este orden:
- Qué cambió (2–4 líneas) y la rama.
- `npm run lint` y `npm run build`: resultado exacto de cada uno.
- Verificación manual pendiente para el usuario (ruta → acción → resultado esperado).
- Hallazgos de la revisión que quedan abiertos.
- Decisiones que tomaste por tu cuenta.
- Commits hechos (hash corto y mensaje) y lo que quedó sin commitear, si hay algo.
