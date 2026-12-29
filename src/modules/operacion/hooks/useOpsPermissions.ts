"use client";

import { useMemo } from "react";

import { useAuth } from "@/lib/hooks/useAuth";

import {
  canReadOpsSection,
  canWriteOpsSection,
  opsSectionsForRole,
} from "../utils/permissions";
import type { OpsSection, OpsSectionKey } from "../utils/sections";

export interface OpsPermissions {
  /** Las sub-pestañas que el rol ve, en el orden de `OPS_SECTIONS`. */
  sections: OpsSection[];
  canRead: (key: OpsSectionKey) => boolean;
  canWrite: (key: OpsSectionKey) => boolean;
}

// Lee la matriz de T-008 con el rol de la sesión. Sin sesión no hay permiso para nada: el
// middleware ya manda a `/login`, pero el primer render puede caer antes de que la cookie se
// hidrate, y en ese hueco no se muestra nada que después haya que esconder.
export function useOpsPermissions(): OpsPermissions {
  const { session } = useAuth();
  const role = session?.role ?? null;

  return useMemo(
    (): OpsPermissions => ({
      sections: role === null ? [] : opsSectionsForRole(role),
      canRead: (key) => role !== null && canReadOpsSection(role, key),
      canWrite: (key) => role !== null && canWriteOpsSection(role, key),
    }),
    [role],
  );
}
