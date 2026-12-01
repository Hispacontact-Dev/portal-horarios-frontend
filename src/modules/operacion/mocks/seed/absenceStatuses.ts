// FIXTURE — estados de ausencia de ejemplo del módulo de operación (T-006).
//
// Son los siete que lista el brief §2. El backend **no** los siembra: el acuerdo de T-005 dice que
// el catálogo arranca vacío, así que sin estos datos no se puede asignar un descanso (necesita
// `status_id`) ni marcar una ausencia en la grilla. Está pedido como `seed-ops-statuses`.
//
// `blocks_shifts` se consume tal cual lo entrega el backend (T-001 §2.2): va en `true` en los que
// ocupan el día completo. `counts_for_coverage` es `z.literal(false)` en el esquema — ningún estado
// de ausencia entra en la cobertura, y un `true` acá no validaría.

import type { AbsenceStatus } from "../../types/absenceStatus";

const CREATED_AT = "2026-11-02T09:05:00";
const CREATED_BY = "u_planeacion";

interface AbsenceStatusSeed {
  id: string;
  name: string;
  blocks_shifts: boolean;
  is_enabled?: boolean;
}

const SEEDS: AbsenceStatusSeed[] = [
  { id: "st_break", name: "Break", blocks_shifts: false },
  { id: "st_almuerzo", name: "Almuerzo", blocks_shifts: false },
  { id: "st_descanso", name: "Descanso semanal", blocks_shifts: true },
  { id: "st_vacaciones", name: "Vacaciones", blocks_shifts: true },
  { id: "st_incapacidad", name: "Incapacidad", blocks_shifts: true },
  { id: "st_permiso", name: "Permiso", blocks_shifts: true },
  // Deshabilitado a propósito: los selectores tienen que poder mostrar un catálogo donde no todo
  // es elegible, y con todos habilitados ese caso no aparece.
  { id: "st_otro", name: "Otro", blocks_shifts: false, is_enabled: false },
];

export const SEED_ABSENCE_STATUSES: AbsenceStatus[] = SEEDS.map((seed) => ({
  id: seed.id,
  name: seed.name,
  is_enabled: seed.is_enabled ?? true,
  blocks_shifts: seed.blocks_shifts,
  counts_for_coverage: false,
  created_at: CREATED_AT,
  created_by: CREATED_BY,
  updated_at: null,
  updated_by: null,
}));
