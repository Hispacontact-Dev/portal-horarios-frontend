"use client";

import { createContext, useContext, useMemo, useReducer, type ReactNode } from "react";

import {
  INITIAL_OPS_DATA_STATE,
  opsDataReducer,
  type OpsDataAction,
  type OpsDataState,
} from "./opsDataReducer";

interface OpsDataContextValue {
  state: OpsDataState;
  dispatch: (action: OpsDataAction) => void;
}

const OpsDataContext = createContext<OpsDataContextValue | null>(null);

/**
 * El estado de datos del módulo, montado una sola vez en el layout de `/operacion`.
 *
 * Vive arriba de las sub-pestañas y no dentro de cada vista a propósito: así lo que cargó
 * Programación sigue estando cuando se vuelve de Cobertura, y las dos leen la misma semana en vez
 * de pedirla cada una. Es memoria de la pestaña del navegador: se pierde al recargar, porque lo
 * único que este frontend persiste por su cuenta es la sesión (`AGENTS.md`).
 */
export function OpsDataProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(opsDataReducer, INITIAL_OPS_DATA_STATE);
  const value = useMemo(() => ({ state, dispatch }), [state]);

  return <OpsDataContext.Provider value={value}>{children}</OpsDataContext.Provider>;
}

export function useOpsData(): OpsDataContextValue {
  const value = useContext(OpsDataContext);
  if (value === null) {
    throw new Error("useOpsData se usó fuera de OpsDataProvider (layout de /operacion)");
  }
  return value;
}
