// FIXTURE — campañas de ejemplo del módulo de operación (T-006).
//
// Dos campañas, con `slot_minutes` distinto a propósito: una grilla que arme mal sus columnas
// funciona con 30 y se rompe con 60, y con una sola granularidad eso no se ve.

import type { Campaign } from "../../types/campaign";

const CREATED_AT = "2026-11-02T09:00:00";
const CREATED_BY = "u_planeacion";

export const SEED_CAMPAIGNS: Campaign[] = [
  {
    id: "c_soporte",
    name: "Soporte Claro",
    is_enabled: true,
    operating_start: "07:00",
    operating_end: "20:30",
    slot_minutes: 30,
    created_at: CREATED_AT,
    created_by: CREATED_BY,
    updated_at: null,
    updated_by: null,
  },
  {
    id: "c_ventas",
    name: "Ventas Movistar",
    is_enabled: true,
    operating_start: "06:00",
    operating_end: "22:00",
    slot_minutes: 60,
    created_at: CREATED_AT,
    created_by: CREATED_BY,
    updated_at: null,
    updated_by: null,
  },
];
