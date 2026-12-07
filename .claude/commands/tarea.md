---
description: Toma una tarea de Jira de punta a punta en una rama nueva — plan aprobado, implementación por pasos verificables, revisión de la rama y resumen. No commitea ni pushea.
argument-hint: "SCRUM-N | T-0NN"
allowed-tools: Read, Write, Edit, Grep, Glob, Bash, Agent, mcp__atlassian__getJiraIssue, mcp__atlassian__searchJiraIssuesUsingJql, mcp__atlassian__listJiraIssueComments
---

Tarea pedida: $ARGUMENTS

Flujo semi-autónomo. Hay **un solo punto de aprobación** (el plan); después trabajás sin pedir permiso paso a paso, salvo las paradas obligatorias de abajo.

## 1. Entender (sin tocar código)

1. Delegá en el subagente `jira-planner` con la tarea. Si dice que es solo de backend o que está bloqueada por una tarea abierta, pará y decíselo al usuario.
2. Corré `git status`. Si hay cambios sin guardar, pará y avisá: no mezclamos trabajo.
3. Aplicá la skill `story` con el brief: criterios Dado/Cuando/Entonces (máx. 3), mini plan (máx. 5 bullets) y "Fuera de alcance". Si el brief tiene **huecos**, preguntalos junto con el plan; no los rellenes.
4. **Esperá la aprobación del usuario.** (La constitución exige criterios acordados antes del código.)

## 2. Rama

Con el plan aprobado: `git switch -c feature/SCRUM-N-<slug-corto-en-minusculas>` desde la rama actual del usuario. Nunca trabajes sobre `main`.

## 3. Implementar (skill `pair`, en lote)

- Armá la lista de pasos con su verificación (automática: `npm run lint` + `npm run build`; manual: ruta + acción + resultado esperado) y seguí **sin esperar otra aprobación**: ya está cubierta por el plan aprobado. Mostrala en el resumen final.
- Un ciclo completo por paso (declarar el criterio → código mínimo → `npm run lint` y `npm run build` con la salida real), uno tras otro.
- Todo el código nuevo del módulo de agentes va bajo `ops/` (regla de no intrusión). Corré `bash scripts/check-ops-rules.sh` antes de cerrar.
- No agregues dependencias, no instales paquetes, no agregues un runner de tests: lo decide el usuario.
- **Pará de inmediato y preguntá** si: hay que tomar una decisión de diseño que no está en el plan; hay que editar un archivo fuera de `ops/` que no esté en la lista de excepciones de T-001; `lint` o `build` siguen fallando tras dos intentos; el endpoint que necesitás no existe en el backend (reflejá el estado real, no simules datos); el cambio toca una pregunta abierta (C-04, C-06, C-07, C-13, C-16).
- No commitees, no pushees, no transiciones ni comentes la tarea en Jira.
- No podés abrir el navegador: la verificación manual la describís con precisión y la hace el usuario. No la declares verificada.

## 4. Revisar la propia rama

Ejecutá el procedimiento de `/revisar-rama` sobre lo hecho. Si hay hallazgos **bloqueantes**, corregilos (una sola pasada) y volvé a correr `npm run lint` y `npm run build`. Lo `importante` y `menor` se reportan, no se arreglan sin pedido.

## 5. Entregar

Respondé corto, en este orden:
- Qué cambió (2–4 líneas) y la rama.
- `npm run lint` y `npm run build`: resultado exacto de cada uno.
- Verificación manual pendiente para el usuario (ruta → acción → resultado esperado).
- Hallazgos de la revisión que quedan abiertos.
- Decisiones que tomaste por tu cuenta.
- Mensaje(s) de commit sugerido(s) en español, funcionalidad y refactor por separado. El commit lo hace el usuario.
