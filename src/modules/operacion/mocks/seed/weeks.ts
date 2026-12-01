// FIXTURE — las semanas de ejemplo del módulo de operación (T-006).
//
// Tres, como pide el desglose, y con perfiles distintos a propósito: con tres semanas iguales no se
// distingue una grilla publicada de una en construcción, ni una semana a medio programar de un bug.
//
// Son relativas a hoy y no fechas fijas: una fixture con fechas de noviembre de 2026 dejaría de
// caer en "la semana en curso" al día siguiente, y `server_today` tiene que seguir cayendo dentro
// de la semana del medio.

import { addWeeks, mondayOf, toISODate } from "@/lib/utils/week";

import type { IsoDate } from "../../types/primitives";
import type { WeekPublicationState } from "../../types/publication";

/** Cuánta programación tiene una semana sembrada. */
export type SeedWeekProfile = "full" | "sparse";

export interface SeedWeek {
  week_start: IsoDate;
  state: WeekPublicationState;
  profile: SeedWeekProfile;
}

/**
 * Las tres semanas, calculadas sobre el lunes de la semana en curso.
 *
 * Es una función y no una constante: un módulo evaluado una vez al cargar la página congelaría el
 * "hoy", y el mock tiene que seguir siendo correcto si la pestaña queda abierta cruzando la
 * medianoche de un domingo.
 */
export function seedWeeks(): SeedWeek[] {
  const monday = mondayOf(new Date());

  return [
    // La anterior, publicada y completa: la grilla de solo lectura.
    { week_start: toISODate(addWeeks(monday, -1)), state: "published", profile: "full" },
    // La en curso, en construcción y completa.
    { week_start: toISODate(monday), state: "draft", profile: "full" },
    // La próxima, casi vacía: el estado vacío y la grilla a medio programar.
    { week_start: toISODate(addWeeks(monday, 1)), state: "draft", profile: "sparse" },
  ];
}

export function currentSeedWeek(): SeedWeek {
  return seedWeeks()[1];
}
