"use client";

import { useAsyncAction } from "@/lib/hooks/useAsyncAction";

import { publishWeek } from "../api/publications";
import { useOpsData } from "../store/OpsDataProvider";
import type { PublishInput, WeekPublication } from "../types/publication";

/**
 * Publicar una semana, y lo que eso invalida.
 *
 * Publicar cambia el `state` de la semana, y ese dato viaja dentro de la programación
 * (`WeekProgram.state`), así que lo cacheado de esa campaña queda viejo: se tira entero y lo que
 * esté en pantalla se vuelve a leer. Es la contracara del guardado, que solo parcha un día.
 *
 * Los borradores no se tocan: publicar no es motivo para perder trabajo sin guardar.
 *
 * Es idempotente en el backend (publicar dos veces devuelve la publicación original), y
 * despublicar no existe: C-07 sigue abierta.
 */
export function usePublishWeek(campaignId: string) {
  const { dispatch } = useOpsData();
  const { state, submit } = useAsyncAction<PublishInput, WeekPublication>(publishWeek);

  async function publish(weekStart: string): Promise<void> {
    const published = await submit({ campaign_id: campaignId, week_start: weekStart });
    if (published === undefined) return;

    dispatch({ type: "cache/invalidate", campaignId });
  }

  return { state, publish };
}
