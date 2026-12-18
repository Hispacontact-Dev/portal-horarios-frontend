// FIXTURE — actividades de ejemplo del módulo de operación (T-006).
//
// Ocho en la campaña principal y tres en la segunda, como pide el desglose. Dos van con
// `counts_for_coverage: false` para que la regla del brief §9 se pueda ver: aparecen en la
// programación del agente y **no** suman en la cobertura. Con todas en `true` esa regla no se
// distingue de "no hay bug".
//
// Los hex son dato de negocio, no tokens del tema: es la excepción sancionada de T-001 §2.3, y acá
// son exactamente el valor que mandaría el backend.
//
// El `sort_order` sale de la posición en `SEEDS`, por campaña, y **no es el alfabético** a
// propósito: con "Inbound telefónico" primero y "Backoffice" sexto se ve de un vistazo que la tabla
// respeta el orden configurado (T-026) y no el nombre. Con una fixture ya ordenada por nombre, las
// dos reglas darían la misma lista y el orden no se podría verificar a ojo.

import type { Activity } from "../../types/activity";

const CREATED_AT = "2026-11-02T09:15:00";
const CREATED_BY = "u_planeacion";

interface ActivitySeed {
  id: string;
  campaign_id: string;
  name: string;
  color: string;
  counts_for_coverage: boolean;
  is_enabled?: boolean;
}

const SEEDS: ActivitySeed[] = [
  { id: "act_inbound", campaign_id: "c_soporte", name: "Inbound telefónico", color: "#2563eb", counts_for_coverage: true },
  { id: "act_outbound", campaign_id: "c_soporte", name: "Outbound", color: "#7c3aed", counts_for_coverage: true },
  { id: "act_chat", campaign_id: "c_soporte", name: "Chat", color: "#0891b2", counts_for_coverage: true },
  { id: "act_whatsapp", campaign_id: "c_soporte", name: "WhatsApp", color: "#16a34a", counts_for_coverage: true },
  { id: "act_correo", campaign_id: "c_soporte", name: "Correo", color: "#ca8a04", counts_for_coverage: true },
  { id: "act_backoffice", campaign_id: "c_soporte", name: "Backoffice", color: "#475569", counts_for_coverage: true },
  { id: "act_formacion", campaign_id: "c_soporte", name: "Capacitación", color: "#db2777", counts_for_coverage: false },
  { id: "act_reunion", campaign_id: "c_soporte", name: "Reunión de equipo", color: "#9333ea", counts_for_coverage: false },
  { id: "act_venta", campaign_id: "c_ventas", name: "Venta telefónica", color: "#1d4ed8", counts_for_coverage: true },
  { id: "act_retencion", campaign_id: "c_ventas", name: "Retención", color: "#c2410c", counts_for_coverage: true },
  { id: "act_posventa", campaign_id: "c_ventas", name: "Posventa", color: "#0f766e", counts_for_coverage: true },
];

// Cuántas van declaradas antes en la misma campaña: es el `sort_order` que el backend habría
// dejado al crearlas una tras otra, porque el alta nace al final del catálogo de su campaña.
function seedSortOrder(index: number): number {
  const { campaign_id } = SEEDS[index]!;
  return SEEDS.slice(0, index).filter((seed) => seed.campaign_id === campaign_id).length;
}

export const SEED_ACTIVITIES: Activity[] = SEEDS.map((seed, index) => ({
  id: seed.id,
  campaign_id: seed.campaign_id,
  name: seed.name,
  color: seed.color,
  counts_for_coverage: seed.counts_for_coverage,
  sort_order: seedSortOrder(index),
  is_enabled: seed.is_enabled ?? true,
  created_at: CREATED_AT,
  created_by: CREATED_BY,
  updated_at: null,
  updated_by: null,
}));
