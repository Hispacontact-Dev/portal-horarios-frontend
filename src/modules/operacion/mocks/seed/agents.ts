// FIXTURE — agentes de ejemplo del módulo de operación (T-006).
//
// Veinticuatro a mano, dentro del rango que pide el desglose (15-30), repartidos en las dos
// campañas. Las variantes están puestas a propósito: tres inactivos (el maestro conserva a los que
// se dieron de baja), horas contratadas distintas, `user_id` casi siempre en `null` —el caso normal
// mientras C-06 esté abierta— y `allowed_activity_ids` distinto por agente, para que la grilla
// tenga a quién negarle una actividad.
//
// `NEXT_PUBLIC_OPS_MOCKS_AGENTS` sube o baja la cantidad: es la prueba de carga de T-006. Los
// extras se sintetizan sobre los mismos datos, así que el maestro y la grilla siempre cuentan lo
// mismo.

import type { Agent, AgentStatus } from "../../types/agent";

const CREATED_AT = "2026-11-03T10:00:00";
const CREATED_BY = "u_planeacion";

const SOPORTE_ACTIVITIES = [
  "act_inbound",
  "act_outbound",
  "act_chat",
  "act_whatsapp",
  "act_correo",
  "act_backoffice",
  "act_formacion",
  "act_reunion",
];

const VENTAS_ACTIVITIES = ["act_venta", "act_retencion", "act_posventa"];

interface AgentSeed {
  name: string;
  campaignId: string;
  status: AgentStatus;
  hours: number;
  /** Índices dentro de las actividades de su campaña. */
  activities: number[];
  userId?: string;
}

const SEEDS: AgentSeed[] = [
  { name: "Laura Gómez Restrepo", campaignId: "c_soporte", status: "active", hours: 46, activities: [0, 2, 3, 7], userId: "u_laura" },
  { name: "Andrés Felipe Cardona", campaignId: "c_soporte", status: "active", hours: 46, activities: [0, 1, 7] },
  { name: "Natalia Ospina Vélez", campaignId: "c_soporte", status: "active", hours: 42, activities: [2, 3, 4, 7] },
  { name: "Juan David Herrera", campaignId: "c_soporte", status: "active", hours: 46, activities: [0, 5, 6, 7] },
  { name: "Carolina Mejía Zapata", campaignId: "c_soporte", status: "active", hours: 24, activities: [2, 3] },
  { name: "Sebastián Arango Ruiz", campaignId: "c_soporte", status: "active", hours: 46, activities: [0, 1, 4, 7] },
  { name: "Daniela Castaño Mora", campaignId: "c_soporte", status: "active", hours: 42, activities: [3, 4, 5, 7] },
  { name: "Mateo Villa Jaramillo", campaignId: "c_soporte", status: "active", hours: 46, activities: [0, 2, 7] },
  { name: "Valentina Ríos Londoño", campaignId: "c_soporte", status: "active", hours: 36, activities: [2, 3, 6, 7] },
  { name: "Santiago Betancur Díaz", campaignId: "c_soporte", status: "active", hours: 46, activities: [0, 1, 5, 7], userId: "u_santiago" },
  { name: "Manuela Saldarriaga", campaignId: "c_soporte", status: "inactive", hours: 42, activities: [0, 2, 7] },
  { name: "Camilo Ortiz Henao", campaignId: "c_soporte", status: "active", hours: 46, activities: [4, 5, 7] },
  { name: "Isabela Marín Cuartas", campaignId: "c_soporte", status: "active", hours: 20, activities: [2, 3] },
  { name: "Felipe Zuluaga Gil", campaignId: "c_soporte", status: "active", hours: 46, activities: [0, 1, 2, 7] },
  { name: "Sara Montoya Agudelo", campaignId: "c_soporte", status: "active", hours: 42, activities: [3, 4, 7] },
  { name: "Nicolás Vargas Peláez", campaignId: "c_soporte", status: "active", hours: 46, activities: [0, 5, 7] },
  { name: "Luisa Fernanda Quintero", campaignId: "c_soporte", status: "inactive", hours: 24, activities: [2, 3] },
  { name: "Tomás Escobar Uribe", campaignId: "c_soporte", status: "active", hours: 46, activities: [0, 1, 6, 7] },
  { name: "Paula Andrea Correa", campaignId: "c_ventas", status: "active", hours: 46, activities: [0, 1, 2], userId: "u_paula" },
  { name: "Julián Ramírez Salazar", campaignId: "c_ventas", status: "active", hours: 46, activities: [0, 2] },
  { name: "Mariana Torres Gaviria", campaignId: "c_ventas", status: "active", hours: 42, activities: [0, 1] },
  { name: "Esteban Álvarez Pineda", campaignId: "c_ventas", status: "active", hours: 46, activities: [0, 1, 2] },
  { name: "Catalina Duque Serna", campaignId: "c_ventas", status: "active", hours: 36, activities: [1, 2] },
  { name: "Óscar Iván Patiño", campaignId: "c_ventas", status: "inactive", hours: 46, activities: [0, 2] },
];

function activityIdsFor(seed: AgentSeed): string[] {
  const catalog = seed.campaignId === "c_ventas" ? VENTAS_ACTIVITIES : SOPORTE_ACTIVITIES;
  return seed.activities.map((index) => catalog[index]);
}

function toAgent(seed: AgentSeed, index: number): Agent {
  return {
    id: `ag_${String(index + 1).padStart(3, "0")}`,
    full_name: seed.name,
    campaign_id: seed.campaignId,
    status: seed.status,
    allowed_activity_ids: activityIdsFor(seed),
    weekly_contracted_hours: seed.hours,
    user_id: seed.userId ?? null,
    created_at: CREATED_AT,
    created_by: CREATED_BY,
    updated_at: null,
    updated_by: null,
  };
}

/**
 * Los agentes sembrados. Con `count` por encima de los que hay escritos a mano, los extras se
 * sintetizan reciclando las mismas plantillas y numerando el nombre: lo que la prueba de carga
 * necesita es volumen con datos coherentes, no nombres distintos.
 */
export function buildSeedAgents(count: number): Agent[] {
  return Array.from({ length: count }, (_unused, index) => {
    const seed = SEEDS[index % SEEDS.length];
    const round = Math.floor(index / SEEDS.length);
    const agent = toAgent(seed, index);
    return round === 0 ? agent : { ...agent, full_name: `${seed.name} (${round + 1})`, user_id: null };
  });
}
