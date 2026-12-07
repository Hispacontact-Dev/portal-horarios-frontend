---
description: Lista las tareas pendientes del backlog en Jira (proyecto SCRUM) y propone cuál tomar. Solo lectura.
argument-hint: "[BL-NN | etiqueta | texto libre]"
allowed-tools: mcp__atlassian__searchJiraIssuesUsingJql, mcp__atlassian__getJiraIssue, Read, Grep, Glob
---

Mostrame qué hay para trabajar en el frontend. Filtro opcional: $ARGUMENTS

1. Buscá en Jira (sitio `marinstvvnn.atlassian.net`) con JQL: `project = SCRUM AND labels = horarios AND statusCategory != Done ORDER BY labels ASC, key ASC`. Si el filtro es una etiqueta tipo `bl-02`, agregalo como `AND labels = "bl-02"`.
2. Quedate con las tareas que tocan el frontend (pantallas, componentes, hooks, wrappers de API, tipos, utilidades). Las de endpoints, servicios o modelos son del backend: contalas aparte, sin listarlas.
3. Para cada una, mirá si el código ya la cubre (`src/app/(ops)/`, `src/components/ops/`, `src/lib/api/ops/`, `src/lib/hooks/ops/`) y marcala: `pendiente`, `parcial` o `ya existe (verificar)`. Indicá también si el endpoint que necesita ya existe en `../Portal-Horarios-Backend/`.
4. Devolvé una tabla `clave · T-0NN · título · épica (BL-NN) · estado en código · endpoint (sí/no) · bloqueada por`, y al final **una** recomendación de cuál tomar primero con el motivo en una línea.

No transiciones ni comentes nada en Jira. Siguiente paso para el usuario: `/tarea SCRUM-N`.
