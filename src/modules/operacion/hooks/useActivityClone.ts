"use client";

import { useMemo, useState } from "react";

import { classifyError, type ClassifiedError } from "@/lib/api/errors";
import { useAsyncAction } from "@/lib/hooks/useAsyncAction";
import { useAsyncResource } from "@/lib/hooks/useAsyncResource";

import { bulkCreateActivities, getActivityTemplate, listActivities } from "../api/activities";
import { updateCampaign } from "../api/campaigns";
import type { Activity, ActivityBulkRow, ActivityBulkSkipped } from "../types/activity";
import type { Campaign, CampaignUpdate } from "../types/campaign";
import {
  buildClonePlan,
  candidatesFromCampaign,
  candidatesFromTemplate,
  type CloneCandidate,
  type ClonePlan,
} from "../utils/activityClone";

/**
 * De dónde sale el catálogo que se va a copiar.
 *
 * La plantilla no es una campaña y por eso no se modela como una: viene sin `id`, sin franjas y sin
 * nada que configurar, así que las dos ramas no comparten más que el nombre de la variante.
 */
export type CloneSource = { kind: "template" } | { kind: "campaign"; campaign: Campaign };

/** En qué terminó la copia. */
export interface ActivityCloneOutcome {
  created: readonly Activity[];
  /** Lo que el backend saltó, con el número de fila y el motivo. */
  skipped: readonly ActivityBulkSkipped[];
  /** Si se pidieron las franjas: `true` si quedaron copiadas. */
  slotsCopied: boolean;
  /**
   * Por qué no se copiaron las franjas, o `null`.
   *
   * Va aparte del error del lote porque son dos escrituras y la primera ya entró: las actividades
   * creadas no se deshacen porque la jornada no haya podido guardarse.
   */
  slotsError: ClassifiedError | null;
}

export interface ActivityCloneState {
  /** Lo que se va a crear y lo que se omite, o `null` mientras se lee el origen. */
  plan: ClonePlan | null;
  /** La lectura del origen está en viaje. */
  isLoadingSource: boolean;
  /** El origen no se pudo leer: sin eso no hay nada que previsualizar. */
  sourceError: ClassifiedError | null;
  retrySource: () => void;
  /** Si además se copia la jornada. Siempre `false` con la plantilla, que no trae franjas. */
  includeSlots: boolean;
  setIncludeSlots: (value: boolean) => void;
  /** La jornada que se copiaría, o `null` si el origen no tiene una que copiar. */
  slotsPreview: CampaignUpdate | null;
  isSubmitting: boolean;
  /** El error del lote, que no deja nada creado. */
  error: ClassifiedError | null;
  outcome: ActivityCloneOutcome | null;
  submit: () => void;
}

/** Lo que viaja en la escritura, ya resuelto: el lote y, si se pidió, la jornada. */
interface ActivityCloneInput {
  campaignId: string;
  rows: readonly ActivityBulkRow[];
  /** `null` cuando no se copian las franjas. */
  slots: CampaignUpdate | null;
}

/**
 * Copia el catálogo primero y la jornada después, y **no deshace lo primero si falla lo segundo**.
 *
 * El orden importa: las actividades son lo que la tarea viene a resolver y la jornada es el extra. Si
 * la jornada falla, el catálogo igual quedó creado y lo que corresponde es decirlo —se configura en
 * la pestaña Campañas, que ya existe— y no inventar un deshacer que el backend no ofrece.
 */
async function applyClone(input: ActivityCloneInput): Promise<ActivityCloneOutcome> {
  const result = await bulkCreateActivities(input.campaignId, input.rows);

  if (input.slots === null) {
    return { ...result, slotsCopied: false, slotsError: null };
  }

  try {
    await updateCampaign(input.campaignId, input.slots);
    return { ...result, slotsCopied: true, slotsError: null };
  } catch (error) {
    // Se atrapa a propósito: dejar que suba convertiría un lote que entró en un error a secas, y la
    // pantalla diría que no se copió nada cuando sí se copiaron las actividades.
    return { ...result, slotsCopied: false, slotsError: classifyError(error) };
  }
}

/**
 * Arrancar el catálogo de una campaña desde la plantilla inicial o desde otra campaña (T-030).
 *
 * Tres cosas que no se ven en la firma:
 *
 * 1. **Nada sale a la red hasta `submit`.** Leer el origen es una lectura, y el plan —qué se crea,
 *    qué se omite— se calcula en cliente sobre el catálogo que la pantalla ya tiene. Es lo que hace
 *    posible la vista previa que pide la tarea.
 * 2. **El lote es una sola llamada**, así que la escritura va por `useAsyncAction` como el resto del
 *    módulo. No hace falta el hook propio de la carga masiva de agentes, que existe porque ahí el
 *    archivo se parte en tandas para mostrar avance.
 * 3. **`includeSlots` se ignora con la plantilla.** La plantilla no tiene jornada que copiar, y
 *    dejar la casilla activa ahí prometería algo que no va a pasar.
 *
 * ```tsx
 * const clone = useActivityClone(campaign.id, activities, source);
 * ```
 */
export function useActivityClone(
  /** La campaña que recibe el catálogo: la activa del módulo. */
  campaignId: string,
  /** El catálogo que esa campaña ya tiene, para saber qué nombres están tomados. */
  destination: readonly Activity[],
  /** El origen elegido, o `null` si todavía no se eligió ninguno. */
  source: CloneSource | null,
  /**
   * Se llama apenas la copia termina, con lo que haya quedado.
   *
   * **Al terminar y no al cerrar el diálogo**: lo creado ya está, y atar el refresco del catálogo al
   * botón de salida lo perdería cada vez que alguien cierre con Escape o con un clic en el fondo.
   */
  onApplied?: (outcome: ActivityCloneOutcome) => void,
): ActivityCloneState {
  const [includeSlotsChoice, setIncludeSlots] = useState(true);

  const sourceKey = source === null ? "" : source.kind === "template" ? "template" : source.campaign.id;

  // La lectura del origen: la plantilla o el catálogo de la otra campaña, reducidas a candidatas acá
  // mismo. Se mapea dentro del `fetch` y no después para que el estado tenga un solo tipo: las dos
  // respuestas tienen forma distinta y guardarlas sin reducir obligaría a adivinar cuál llegó.
  //
  // Sin origen elegido no se pide nada, y cambiar de origen cancela lo que haya quedado en vuelo,
  // que es lo que `useAsyncResource` ya hace al cambiar sus `deps`.
  const { state: sourceState, retry } = useAsyncResource<CloneCandidate[]>(
    (signal) => {
      if (source === null) return Promise.resolve([]);
      return source.kind === "template"
        ? getActivityTemplate(signal).then(candidatesFromTemplate)
        : listActivities(source.campaign.id, signal).then(candidatesFromCampaign);
    },
    [sourceKey],
  );

  // `empty` también es una lectura que llegó: `useAsyncResource` separa el arreglo vacío en su propio
  // estado, y un origen sin actividades activas es un resultado legítimo —la pantalla tiene que poder
  // decir "no hay nada para copiar"— y no una lectura que todavía no está.
  const candidates =
    sourceState.status === "success" || sourceState.status === "empty" ? sourceState.data : null;

  const plan = useMemo<ClonePlan | null>(() => {
    if (source === null || candidates === null) return null;
    return buildClonePlan(candidates, destination);
  }, [source, candidates, destination]);

  // La jornada solo existe cuando el origen es una campaña: la plantilla no trae ninguna.
  const slotsPreview: CampaignUpdate | null =
    source === null || source.kind === "template"
      ? null
      : {
          operating_start: source.campaign.operating_start,
          operating_end: source.campaign.operating_end,
          slot_minutes: source.campaign.slot_minutes,
        };

  const includeSlots = slotsPreview !== null && includeSlotsChoice;

  const { state, submit: send } = useAsyncAction(applyClone);
  // `useAsyncAction` no guarda el resultado —su estado de éxito no lleva datos, los devuelve la
  // promesa—, así que el desenlace se sostiene acá para que la pantalla pueda mostrarlo.
  const [outcome, setOutcome] = useState<ActivityCloneOutcome | null>(null);

  function submit() {
    // Un plan sin filas no tiene nada que mandar: todas las candidatas se omitieron, y el lote vacío
    // sería una escritura que no crea nada.
    if (plan === null || plan.rows.length === 0) return;

    void send({ campaignId, rows: plan.rows, slots: includeSlots ? slotsPreview : null }).then(
      (applied) => {
        // `undefined` es el envío que falló o se canceló: el error ya quedó en el estado de
        // `useAsyncAction` y la pantalla sigue mostrando la vista previa para reintentar.
        if (applied === undefined) return;
        setOutcome(applied);
        onApplied?.(applied);
      },
    );
  }

  return {
    plan,
    isLoadingSource: source !== null && sourceState.status === "loading",
    sourceError: sourceState.status === "error" ? sourceState.error : null,
    retrySource: retry,
    includeSlots,
    setIncludeSlots,
    slotsPreview,
    isSubmitting: state.status === "submitting",
    error: state.status === "error" ? state.error : null,
    outcome,
    submit,
  };
}
