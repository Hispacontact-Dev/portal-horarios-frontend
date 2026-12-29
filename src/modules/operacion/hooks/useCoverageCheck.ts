"use client";

import { useAsyncResource } from "@/lib/hooks/useAsyncResource";

import { getCoverage } from "../api/coverage";
import type { CoverageTable } from "../types/coverage";

/**
 * La tabla de cobertura **del backend**, solo para contrastarla con la del motor.
 *
 * `GET /cobertura` está marcado como opcional en el contrato justamente porque el cálculo de verdad
 * es el del cliente (`engine/coverage.ts`). Este hook existe para que las dos cuentas se vean lado a
 * lado: si no coinciden, una de las dos está mal y hay que saberlo antes de que la grilla las use.
 *
 * Es andamiaje de T-007 y se va con la vista de prueba.
 */
export function useCoverageCheck(campaignId: string, date: string) {
  return useAsyncResource<CoverageTable>(
    (signal) => getCoverage({ campaign_id: campaignId, date }, signal),
    [campaignId, date],
    { isEmpty: () => false },
  );
}
