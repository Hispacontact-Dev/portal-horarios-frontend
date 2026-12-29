"use client";

import { useAsyncResource } from "@/lib/hooks/useAsyncResource";

import { listCampaigns } from "../api/campaigns";
import type { Campaign } from "../types/campaign";

/**
 * El catálogo de campañas para el selector del módulo.
 *
 * Deja afuera las deshabilitadas: `GET /campanas` las devuelve igual (no acepta filtro), pero
 * pedirle la programación de una campaña deshabilitada es un 422 del backend. El selector no
 * ofrece lo que después no se puede consultar.
 *
 * @param enabled Si hace falta el catálogo en esta pantalla. En `false` el recurso queda vacío sin
 * tocar la red: la sub-pestaña del agente no elige campaña y `GET /campanas` le contesta 403
 * (`require_ops_read`), así que pedirlo ahí sería pedir un error. Es un parámetro y no una
 * condición en el llamador porque un hook no se puede llamar condicionalmente.
 */
export function useCampaigns(enabled = true) {
  return useAsyncResource<Campaign[]>(
    async (signal) => {
      if (!enabled) return [];
      const campaigns = await listCampaigns(signal);
      return campaigns.filter((campaign) => campaign.is_enabled);
    },
    [enabled],
  );
}
