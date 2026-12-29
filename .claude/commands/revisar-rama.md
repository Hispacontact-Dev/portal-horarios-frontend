---
description: Revisa los cambios de la rama actual (incluidos los no commiteados) con revisores en paralelo y consolida un informe por severidad. Solo lectura.
argument-hint: "[rama-base] (por omisión, la rama por defecto del remoto)"
allowed-tools: Read, Grep, Glob, Bash, Agent
---

Revisá la rama actual. Base indicada: $ARGUMENTS

## Pasos

1. **Base.** Si no te dieron base, usá `git symbolic-ref --short refs/remotes/origin/HEAD` y, si falla, `origin/main`. Calculá `git merge-base <base> HEAD`.
2. **Alcance.** `git diff --stat <merge-base>` (incluye lo no commiteado) y `git ls-files --others --exclude-standard`. Si no hay cambios, decilo y terminá.
3. **Chequeos mecánicos.** Corré `bash scripts/check-ops-rules.sh <base>` (no intrusión, vocabulario, `fetch` suelto, `package.json`), y luego `npm run lint` y `npm run build`. Mostrá el resultado real de cada uno.
4. **Revisores en paralelo** (una sola ronda, todos a la vez, pasándoles la base, la lista de archivos y la salida del paso 3):
   - `revisor-arquitectura`: siempre.
   - `revisor-contrato-api`: si el diff toca `src/lib/api/`, `src/types/` o `src/lib/hooks/`.
   - `revisor-ui`: si el diff toca `src/app/`, `src/components/` o estilos.
5. **Consolidá.** Quitá duplicados. Descartá cualquier hallazgo sin `archivo:línea` o que no puedas confirmar leyendo el código vos mismo.

## Informe (formato fijo)

```
Rama: <rama> vs <base> · <N archivos> · lint: <ok|falla> · build: <ok|falla>
Veredicto: LISTA | LISTA CON AJUSTES | NO LISTA
Bloqueantes: <hallazgos o "ninguno">
Importantes: <...>
Menores: <...>
Decisiones pendientes del usuario/producto: <...>
Verificación manual pendiente: <ruta → acción → resultado esperado>
No verificado: <lo que ningún revisor pudo comprobar>
```

`NO LISTA` si hay algún bloqueante o si `lint`/`build` fallan; `LISTA CON AJUSTES` si solo hay importantes. No edites archivos ni commitees: este comando solo informa.
