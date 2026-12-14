"use client";

import { useMemo, useState } from "react";

import type { ClassifiedError } from "@/lib/api/errors";

import type { Activity } from "../types/activity";
import type { Agent } from "../types/agent";
import type { Campaign } from "../types/campaign";
import { readAgentBulkFile, type AgentBulkFileReport } from "../utils/agentBulkRead";
import { useAgents } from "./useAgents";

/**
 * El archivo de carga masiva elegido y lo que dice su lectura (T-019).
 *
 * **Guarda el texto, no el informe.** El informe se deriva con `useMemo` del texto más el catálogo,
 * así que cuando terminan de llegar los agentes existentes se recalcula solo: un archivo elegido
 * mientras esa lectura viajaba no queda validado contra una lista vacía, que habría dado por nuevos a
 * agentes que ya están.
 *
 * Los duplicados se miran contra los agentes de la campaña **en cualquier estado**: un inactivo sigue
 * ocupando el nombre porque la unicidad del backend no mira el estado.
 *
 * ```tsx
 * const file = useAgentBulkFile({ campaign, activities, activitiesReady });
 * ```
 */
export interface UseAgentBulkFileOptions {
  campaign: Campaign;
  activities: readonly Activity[];
  /**
   * Si el catálogo de actividades ya está resuelto.
   *
   * Sin él no se puede validar: toda actividad del archivo saldría como inexistente, que es el
   * diagnóstico opuesto al correcto.
   */
  activitiesReady: boolean;
}

export interface AgentBulkFileState {
  /** El archivo elegido, para poder nombrarlo en pantalla. */
  fileName: string | null;
  isReading: boolean;
  /** El archivo no se pudo leer: no es un CSV, o el navegador falló. */
  readError: string | null;
  /** El informe, o `null` mientras no haya archivo o el catálogo no esté completo. */
  report: AgentBulkFileReport | null;
  /** Falta catálogo para validar: la lectura espera en vez de dar un diagnóstico falso. */
  isWaitingForContext: boolean;
  /** La lectura de los agentes existentes falló; sin ella no se pueden mirar los duplicados. */
  agentsError: ClassifiedError | null;
  retryAgents: () => void;
  selectFile: (file: File) => void;
  clear: () => void;
}

const NO_AGENTS: readonly Agent[] = [];

/** Lo que este flujo sabe leer. El `.xlsx` se rechaza nombrando la salida, no con un "formato inválido". */
const CSV_PATTERN = /\.csv$/i;

export function useAgentBulkFile({
  campaign,
  activities,
  activitiesReady,
}: UseAgentBulkFileOptions): AgentBulkFileState {
  const [fileName, setFileName] = useState<string | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [isReading, setIsReading] = useState(false);
  const [readError, setReadError] = useState<string | null>(null);

  // `status: null` a propósito: los inactivos también ocupan el nombre.
  const { state, retry } = useAgents({ campaignId: campaign.id, status: null });

  const existingAgents: readonly Agent[] =
    state.status === "success" || state.status === "empty" ? state.data : NO_AGENTS;

  const agentsReady = state.status === "success" || state.status === "empty";
  const isWaitingForContext = text !== null && (!activitiesReady || !agentsReady);

  const report = useMemo(() => {
    if (text === null || !activitiesReady || !agentsReady) return null;
    return readAgentBulkFile(text, { campaign, activities, existingAgents });
  }, [text, activitiesReady, agentsReady, campaign, activities, existingAgents]);

  async function selectFile(file: File) {
    setFileName(file.name);
    setText(null);
    setReadError(null);

    if (!CSV_PATTERN.test(file.name)) {
      // El desglose nombraba Excel, pero leer .xlsx exigiría una dependencia nueva y la plantilla se
      // descarga como CSV: se dice qué hacer en vez de dejar un rechazo sin salida.
      setReadError(
        'El archivo tiene que ser un CSV. Si lo armaste en Excel, usá "Guardar como" y elegí CSV UTF-8.',
      );
      return;
    }

    setIsReading(true);
    try {
      setText(await file.text());
    } catch {
      // Un archivo que el navegador no pudo leer —borrado del disco, sin permiso, ilegible—: no hay
      // nada que diagnosticar de su contenido, así que se dice eso y no un error de formato.
      setReadError("No se pudo leer el archivo. Probá elegirlo de nuevo.");
    } finally {
      setIsReading(false);
    }
  }

  function clear() {
    setFileName(null);
    setText(null);
    setReadError(null);
  }

  return {
    fileName,
    isReading,
    readError,
    report,
    isWaitingForContext,
    agentsError: state.status === "error" ? state.error : null,
    retryAgents: retry,
    selectFile,
    clear,
  };
}
