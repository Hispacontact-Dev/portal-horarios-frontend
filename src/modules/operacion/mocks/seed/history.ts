// FIXTURE — historial de modificaciones de ejemplo (T-006).
//
// Las fechas son relativas a hoy para que los filtros `date_from` / `date_to` se puedan probar: con
// fechas fijas, en unos meses todos los registros caerían fuera de cualquier rango razonable.
//
// La entidad más fina es el agente-día (`day_program`), no la celda: un registro por celda haría el
// historial ilegible (C-04, todavía abierta). `entity_id` del agente-día es compuesto,
// "agente:fecha", como en el Anexo A §3.

import { addDays, toISODate } from "@/lib/utils/week";

import type { OpsChangeRecord, OpsEntityType } from "../../types/history";

interface HistorySeed {
  /** Días hacia atrás desde hoy. */
  daysAgo: number;
  entityType: OpsEntityType;
  entityId: string | null;
  action: string;
  actorId: string;
  actorName: string;
  changes: { field: string; old_value: unknown; new_value: unknown }[];
}

const SEEDS: HistorySeed[] = [
  { daysAgo: 10, entityType: "campaign", entityId: "c_soporte", action: "create", actorId: "u_planeacion", actorName: "Planeación", changes: [{ field: "name", old_value: null, new_value: "Soporte Claro" }] },
  { daysAgo: 10, entityType: "activity", entityId: "act_inbound", action: "create", actorId: "u_planeacion", actorName: "Planeación", changes: [{ field: "name", old_value: null, new_value: "Inbound telefónico" }] },
  { daysAgo: 9, entityType: "absence_status", entityId: "st_otro", action: "disable", actorId: "u_planeacion", actorName: "Planeación", changes: [{ field: "is_enabled", old_value: true, new_value: false }] },
  { daysAgo: 8, entityType: "agent", entityId: "ag_001", action: "create", actorId: "u_planeacion", actorName: "Planeación", changes: [{ field: "full_name", old_value: null, new_value: "Laura Gómez Restrepo" }] },
  { daysAgo: 7, entityType: "agent", entityId: "ag_011", action: "update", actorId: "u_gestion", actorName: "Gestión Humana", changes: [{ field: "status", old_value: "active", new_value: "inactive" }] },
  { daysAgo: 6, entityType: "ops_shift_template", entityId: "sh_nocturno", action: "disable", actorId: "u_planeacion", actorName: "Planeación", changes: [{ field: "is_enabled", old_value: true, new_value: false }] },
  { daysAgo: 5, entityType: "agent", entityId: "ag_003", action: "assign_shift", actorId: "u_planeacion", actorName: "Planeación", changes: [{ field: "shift", old_value: null, new_value: "09:00-17:00" }] },
  { daysAgo: 4, entityType: "agent", entityId: "ag_005", action: "assign_rest", actorId: "u_planeacion", actorName: "Planeación", changes: [{ field: "rest", old_value: null, new_value: "st_descanso" }] },
  { daysAgo: 3, entityType: "agent", entityId: "ag_005", action: "update_rest", actorId: "u_planeacion", actorName: "Planeación", changes: [{ field: "status_id", old_value: "st_descanso", new_value: "st_vacaciones" }] },
  { daysAgo: 2, entityType: "agent", entityId: "ag_007", action: "delete_rest", actorId: "u_planeacion", actorName: "Planeación", changes: [{ field: "rest", old_value: "st_descanso", new_value: null }] },
  // El historial de la grilla se registra contra el agente-día, con `entity_id` compuesto. Los
  // `changes` de los segmentos van sin valores: el detalle celda por celda es lo que C-04 todavía
  // no decidió cómo mostrar.
  { daysAgo: 2, entityType: "day_program", entityId: "ag_001:2026-11-24", action: "save_day_program", actorId: "u_planeacion", actorName: "Planeación", changes: [{ field: "segments", old_value: null, new_value: null }] },
  { daysAgo: 1, entityType: "week_publication", entityId: "c_soporte:2026-11-23", action: "publish", actorId: "u_planeacion", actorName: "Planeación", changes: [{ field: "state", old_value: "draft", new_value: "published" }] },
];

export function buildSeedHistory(): OpsChangeRecord[] {
  const today = new Date();

  return SEEDS.map((seed, index) => ({
    id: `h_${String(index + 1).padStart(3, "0")}`,
    entity_type: seed.entityType,
    entity_id: seed.entityId,
    action: seed.action,
    actor_id: seed.actorId,
    actor_name: seed.actorName,
    changes: seed.changes,
    occurred_at: `${toISODate(addDays(today, -seed.daysAgo))}T14:${String(10 + index).padStart(2, "0")}:00`,
  }));
}
