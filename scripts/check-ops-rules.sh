#!/usr/bin/env bash
# Chequeos mecánicos de las reglas de T-001 sobre los cambios de la rama (commiteados o no).
# Uso: scripts/check-ops-rules.sh [rama-base]
# Sale con 1 si hay archivos editados fuera de ops/ y de la lista cerrada de excepciones,
# o vocabulario prohibido. Lo demás se informa como AVISO.
set -uo pipefail
cd "$(git rev-parse --show-toplevel)"

BASE="${1:-}"
if [ -z "$BASE" ]; then
  BASE="$(git symbolic-ref --quiet --short refs/remotes/origin/HEAD 2>/dev/null || true)"
  BASE="${BASE:-origin/main}"
fi
MERGE_BASE="$(git merge-base "$BASE" HEAD)" || { echo "No pude calcular la base ($BASE)"; exit 2; }
status=0

changed="$(
  {
    git diff --name-only "$MERGE_BASE"
    git ls-files --others --exclude-standard
  } | sort -u
)"

# Dónde vive el módulo nuevo. `src/modules/operacion/` es la ubicación real: T-001 §1.2 lo escribió
# como `src/components/ops/`, `src/lib/api/ops/` y demás —una carpeta `ops/` por capa del portal de
# Junta—, y el módulo terminó en una carpeta propia con su alias `@ops/*`. Los prefijos viejos se
# conservan porque la regla que importa es la misma: lo nuevo va en su carpeta y no se mezcla con el
# portal existente. Sin `modules/operacion` acá, el chequeo marcaba como intrusión cada archivo del
# propio módulo, que es justo lo que viene a proteger.
ops_re='^src/(modules/operacion|app/\(ops\)|components/ops|lib/api/ops|lib/hooks/ops|lib/utils/ops|types/ops)/'
exc_re='^(src/lib/utils/constants\.ts|src/types/session\.ts|src/middleware\.ts|src/lib/utils/history-labels\.ts|src/components/dashboard/Sidebar\.tsx)$'

echo "== 1. No intrusión (T-001 §1.2): archivos de src/ fuera de ops/ =="
outside=""
while IFS= read -r f; do
  [ -z "$f" ] && continue
  case "$f" in src/*) ;; *) continue ;; esac
  if [[ "$f" =~ $ops_re ]]; then continue; fi
  if [[ "$f" =~ $exc_re ]]; then
    echo "  excepción permitida (debe ser aditiva): $f"
  else
    outside="$outside  - $f"$'\n'
  fi
done <<< "$changed"
if [ -n "$outside" ]; then
  echo "FALLA: editados fuera de ops/ y fuera de la lista cerrada:"
  printf '%s' "$outside"
  echo "  (si la rama es un refactor declarado, decide el usuario)"
  status=1
else
  echo "  ok"
fi

echo "== 2. Vocabulario prohibido en src (skill|habilidad|competencia) =="
if grep -rinE "skill|habilidad|competencia" src --include='*.ts' --include='*.tsx' --include='*.css' 2>/dev/null; then
  echo "FALLA: aparecen términos prohibidos (ver arriba)"
  status=1
else
  echo "  ok"
fi

echo "== 3. fetch suelto fuera de src/lib/api/client.ts (AVISO) =="
grep -rnE "(^|[^.A-Za-z_])fetch\(" src --include='*.ts' --include='*.tsx' 2>/dev/null \
  | grep -v '^src/lib/api/client\.ts:' || echo "  ok"

echo "== 4. package.json (AVISO: dependencias nuevas exigen justificación) =="
if git diff --quiet "$MERGE_BASE" -- package.json package-lock.json; then
  echo "  sin cambios"
else
  echo "  CAMBIÓ package.json o package-lock.json:"
  git diff "$MERGE_BASE" --stat -- package.json package-lock.json
fi

exit $status
