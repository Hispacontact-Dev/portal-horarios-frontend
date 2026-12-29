"use client";

import { useMemo } from "react";

import type { ClassifiedError } from "@/lib/api/errors";
import { useAsyncResource } from "@/lib/hooks/useAsyncResource";

import { listShiftTemplates } from "../api/shifts";
import type { ShiftTemplate } from "../types/shift";

// Identidad estable para el catálogo sin datos: un `[]` nuevo por render invalidaría los `useMemo`
// de quien lo consume en cada pasada. Mismo recurso que `NO_STATUSES` en `useAbsenceStatuses`.
const NO_TEMPLATES: readonly ShiftTemplate[] = [];

/**
 * La biblioteca de plantillas de turno (T-031).
 *
 * **No va por `OpsDataProvider`.** Esa caché está indexada por campaña y esta biblioteca es global:
 * `GET /turnos` no toma campaña y la plantilla no tiene `campaign_id` (`ShiftTemplateOut` en
 * `src/schemas/ops_catalog.py`). Meterla ahí obligaría a inventarle una clave de campaña que no
 * tiene. Mismo criterio y mismo motivo que `useAbsenceStatuses`.
 *
 * Devuelve la misma forma que `useAbsenceStatuses` —arreglo, carga, error y `reload`— para que las
 * pantallas del módulo lean una lista de una sola manera. El `status: "empty"` de
 * `useAsyncResource` se aplana a un arreglo vacío sin error: una biblioteca sin plantillas es una
 * lista sin filas, no una falla.
 */
export interface ShiftTemplatesState {
  templates: readonly ShiftTemplate[];
  /** La primera lectura está en viaje: todavía no hay catálogo ni error. */
  isLoading: boolean;
  /** El error de la última lectura, o `null` si no falló. */
  error: ClassifiedError | null;
  /** Vuelve a pedir la biblioteca. Es lo que hace aparecer una baja de circulación sin recargar. */
  reload: () => void;
}

export function useShiftTemplates(): ShiftTemplatesState {
  const { state, refresh } = useAsyncResource(listShiftTemplates, []);

  const templates = useMemo(
    () => (state.status === "success" || state.status === "empty" ? state.data : NO_TEMPLATES),
    [state],
  );

  return {
    templates,
    // `useAsyncResource` conserva los datos viejos mientras recarga, así que esto solo es `true` en
    // la primera lectura: un `reload` no vacía la tabla ni la reemplaza por el esqueleto.
    isLoading: state.status === "loading" && state.data === null,
    error: state.status === "error" ? state.error : null,
    reload: refresh,
  };
}
