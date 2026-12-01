// FIXTURE — notificaciones de ejemplo (T-006).
//
// C-13 sigue abierta y bloquea el módulo: no están definidos el canal, el evento disparador ni los
// destinatarios. Por eso la fixture es mínima y no inventa nada de eso — solo mensaje, cuándo llegó
// y si se leyó. Dos sin leer, para que el estado de "pendiente" se pueda ver.

import { addDays, toISODate } from "@/lib/utils/week";

import type { OpsNotification } from "../../types/notification";

interface NotificationSeed {
  daysAgo: number;
  message: string;
  read: boolean;
}

const SEEDS: NotificationSeed[] = [
  { daysAgo: 0, message: "La semana en curso de Soporte Claro tiene 3 agentes sin programación", read: false },
  { daysAgo: 1, message: "Se publicó la semana anterior de Soporte Claro", read: false },
  { daysAgo: 3, message: "Se asignó el turno Tarde a 6 agentes de Ventas Movistar", read: true },
  { daysAgo: 5, message: "La carga masiva de agentes terminó con 2 filas saltadas", read: true },
];

export function buildSeedNotifications(): OpsNotification[] {
  const today = new Date();

  return SEEDS.map((seed, index) => {
    const date = toISODate(addDays(today, -seed.daysAgo));
    return {
      id: `n_${String(index + 1).padStart(3, "0")}`,
      created_at: `${date}T08:${String(15 + index).padStart(2, "0")}:00`,
      message: seed.message,
      // `null` mientras el usuario no la haya leído.
      read_at: seed.read ? `${date}T09:00:00` : null,
    };
  });
}
