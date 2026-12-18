"use client";

import { useMemo } from "react";

import type { ClassifiedError } from "@/lib/api/errors";
import { useAsyncResource } from "@/lib/hooks/useAsyncResource";

import { listAbsenceStatuses } from "../api/absenceStatuses";
import type { AbsenceStatus } from "../types/absenceStatus";

// Identidad estable para el catálogo sin datos: un `[]` nuevo por render invalidaría los `useMemo`
// de quien lo consume en cada pasada. Mismo recurso que `NO_AGENTS` en `ActividadesView`.
const NO_STATUSES: readonly AbsenceStatus[] = [];

/**
 * El catálogo de estados de programación no operativos (T-027).
 *
 * **No va por `OpsDataProvider`.** Esa caché está indexada por campaña y este catálogo es global:
 * `GET /estados-programacion` no toma campaña y su índice único no tiene campo de alcance. Meterlo
 * ahí obligaría a inventarle una clave de campaña que no tiene.
 *
 * Devuelve la misma forma que `useCampaignActivities` —arreglo, carga, error y `reload`— para que la
 * pantalla trate los dos catálogos igual y no haya dos maneras de leer una lista en la misma vista.
 * El `status: "empty"` de `useAsyncResource` se aplana a un arreglo vacío sin error: un catálogo sin
 * estados es una lista sin filas, no una falla.
 */
export interface AbsenceStatusesState {
  statuses: readonly AbsenceStatus[];
  /** La primera lectura está en viaje: todavía no hay catálogo ni error. */
  isLoading: boolean;
  /** El error de la última lectura, o `null` si no falló. */
  error: ClassifiedError | null;
  /** Vuelve a pedir el catálogo. Es lo que hace aparecer un alta o una baja sin recargar. */
  reload: () => void;
}

export function useAbsenceStatuses(): AbsenceStatusesState {
  const { state, refresh } = useAsyncResource(listAbsenceStatuses, []);

  const statuses = useMemo(
    () =>
      state.status === "success" || state.status === "empty" ? state.data : NO_STATUSES,
    [state],
  );

  return {
    statuses,
    // `useAsyncResource` conserva los datos viejos mientras recarga, así que esto solo es `true` en
    // la primera lectura: un `reload` no vacía la tabla ni la reemplaza por el esqueleto.
    isLoading: state.status === "loading" && state.data === null,
    error: state.status === "error" ? state.error : null,
    reload: refresh,
  };
}
