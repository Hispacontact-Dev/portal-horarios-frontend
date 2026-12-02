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
 */
export function useCampaigns() {
  return useAsyncResource<Campaign[]>(async (signal) => {
    const campaigns = await listCampaigns(signal);
    return campaigns.filter((campaign) => campaign.is_enabled);
  }, []);
}
