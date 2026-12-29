// FIXTURE — estado de publicación de las semanas de ejemplo (T-006).
//
// El store es la ÚNICA fuente del estado de una semana: lo leen `/semanas` y también
// `/programacion`, porque la grilla tiene que poder avisar que lo que se está editando ya está
// publicado. Con dos fuentes, publicar cambiaría una pantalla y no la otra.

import type { WeekPublication } from "../../types/publication";
import type { SeedWeek } from "./weeks";

const PUBLISHED_BY = "u_planeacion";

export function buildSeedPublications(weeks: readonly SeedWeek[]): WeekPublication[] {
  return weeks.flatMap((week) =>
    // Una publicación por campaña y semana: la semana se identifica por campaña + lunes, sin id
    // propio (C-07 dejó la unidad así).
    ["c_soporte", "c_ventas"].map((campaignId) => ({
      campaign_id: campaignId,
      week_start: week.week_start,
      state: week.state,
      // `null` mientras sigue en construcción: todavía nadie la publicó.
      published_at: week.state === "published" ? `${week.week_start}T20:00:00` : null,
      published_by: week.state === "published" ? PUBLISHED_BY : null,
    })),
  );
}
