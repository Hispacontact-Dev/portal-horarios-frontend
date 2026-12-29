"use client";

import { useAsyncResource } from "@/lib/hooks/useAsyncResource";

import type { OpsMockCheckResult } from "../mocks/selfcheck";
import type { ProbeableSectionKey } from "../utils/sections";

/**
 * Corre el auto-chequeo del mock de una sub-pestaña (T-006).
 *
 * El módulo de chequeos se carga en diferido, igual que el resolvedor en `api/client.ts`: con
 * `NEXT_PUBLIC_OPS_MOCKS` apagado el panel no se pinta y este chunk no se pide nunca.
 */
export function useOpsMockSelfCheck(sectionKey: ProbeableSectionKey) {
  return useAsyncResource<OpsMockCheckResult[]>(
    async (signal) => {
      const { runOpsMockSelfCheck } = await import("../mocks/selfcheck");
      return runOpsMockSelfCheck(sectionKey, signal);
    },
    [sectionKey],
  );
}
