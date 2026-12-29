"use client";

import { useState } from "react";

import type { ClassifiedError } from "@/lib/api/errors";
import { useAsyncAction } from "@/lib/hooks/useAsyncAction";

import { updateCampaign } from "../api/campaigns";
import type { Campaign, CampaignUpdate } from "../types/campaign";
import {
  buildCampaignSlotsUpdate,
  campaignSlotsFieldForServerMessage,
  campaignSlotsImpact,
  hasCampaignSlotsChanges,
  validateCampaignSlotsForm,
  valuesFromCampaign,
  type CampaignSlotsFormErrors,
  type CampaignSlotsFormField,
  type CampaignSlotsFormValues,
  type CampaignSlotsImpact,
} from "../utils/campaignSlotsForm";

/**
 * La configuración de franjas de una campaña (T-028): lo que se eligió, lo que falta y el envío.
 *
 * Las reglas no viven acá —son de `utils/campaignSlotsForm.ts`, que se prueba con valores— y el
 * manejo de la escritura tampoco: lo trae `useAsyncAction`, que ya resuelve el doble click, la
 * clasificación del error y el 401. Este hook es el pegamento, y decide de qué campo cuelga lo que
 * contesta el servidor.
 *
 * **Siempre confirma antes de guardar**, a diferencia de `useActivityForm`: el cambio reconfigura la
 * grilla de la campaña entera y lo que afecta no se ve en esta pantalla, sino en la programación de
 * cada semana. Lo que la confirmación muestra sale de `campaignSlotsImpact`, así que el aviso dice
 * lo que este cambio en particular arrastra y no una advertencia genérica.
 *
 * ```tsx
 * const form = useCampaignSlotsForm({ campaign, onSaved: reloadCampaigns });
 * ```
 */
export interface UseCampaignSlotsFormOptions {
  /** La campaña que se está configurando: la activa del módulo (T-022). */
  campaign: Campaign;
  /** Se llama con la campaña que contestó el backend, ya con la configuración nueva. */
  onSaved: (campaign: Campaign) => void;
}

export interface CampaignSlotsFormState {
  values: CampaignSlotsFormValues;
  /** Un mensaje por campo: lo que falta en el cliente, o lo que el servidor devolvió para ese campo. */
  errors: CampaignSlotsFormErrors;
  /** El error del servidor que no corresponde a ningún campo (permiso, red, 404, contrato). */
  formError: ClassifiedError | null;
  /**
   * Lo que contestó el servidor en el último envío, cuelgue de un campo o no.
   *
   * Existe aparte de `formError` y de `errors` porque **el envío ocurre con la confirmación
   * abierta**, y ahí el formulario no está montado: el 422 del rango se mapea a `operating_end`, así
   * que sin esto el guardado fallaría sin decir nada en pantalla. El aviso muestra este mensaje, y
   * al volver al formulario el mismo texto ya está colgado de su campo.
   */
  submitErrorMessage: string | null;
  isSubmitting: boolean;
  /** Si hay algo distinto que guardar. */
  hasChanges: boolean;
  /** Lo que el cambio arrastra, mientras espera confirmación. `null` si no hay nada pendiente. */
  confirmation: CampaignSlotsImpact | null;
  setField: <K extends CampaignSlotsFormField>(field: K, value: CampaignSlotsFormValues[K]) => void;
  /** Valida y, si está todo, pide confirmación. Nunca guarda directo. */
  submit: () => void;
  /** Guarda lo que la confirmación estaba mostrando. */
  confirm: () => void;
  /** Vuelve al formulario sin guardar. */
  cancelConfirmation: () => void;
}

export function useCampaignSlotsForm({
  campaign,
  onSaved,
}: UseCampaignSlotsFormOptions): CampaignSlotsFormState {
  const [values, setValues] = useState<CampaignSlotsFormValues>(() =>
    valuesFromCampaign(campaign),
  );
  const [clientErrors, setClientErrors] = useState<CampaignSlotsFormErrors>({});
  const [confirmation, setConfirmation] = useState<CampaignSlotsImpact | null>(null);

  // El cuerpo viaja como argumento y no por la clausura: así `useAsyncAction` lo guarda en
  // `lastArgs` y su reintento reenvía lo que de verdad falló.
  const { state, submit: send } = useAsyncAction((body: CampaignUpdate) =>
    updateCampaign(campaign.id, body),
  );

  const serverError = state.status === "error" ? state.error : null;
  // De qué campo cuelga lo que contestó el backend. `null` es un error que no es de ningún campo
  // —403, 404, caída de red— y se muestra arriba del formulario.
  const serverField =
    serverError === null ? null : campaignSlotsFieldForServerMessage(serverError.message);

  // Los del cliente pisan a los del servidor: si alguien ya corrigió el rango después del 422, lo
  // que hay que decirle es lo que falta ahora, no lo que estaba mal antes.
  const errors: CampaignSlotsFormErrors =
    serverField === null ? clientErrors : { [serverField]: serverError?.message, ...clientErrors };

  function setField<K extends CampaignSlotsFormField>(field: K, value: CampaignSlotsFormValues[K]) {
    setValues((prev) => ({ ...prev, [field]: value }));
    // Tocar un campo cancela la confirmación: lo que se estaba por confirmar ya no es lo que se
    // guardaría, y dejar el aviso abierto describiría un cambio distinto del que viajaría.
    setConfirmation(null);
    // El mensaje de ese campo se va al tocarlo: dejarlo mientras se corrige convierte la ayuda en
    // ruido. El resto de los campos conserva el suyo.
    setClientErrors((prev) => {
      if (prev[field] === undefined) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  function submit() {
    const found = validateCampaignSlotsForm(values, campaign);
    setClientErrors(found);
    // Nada sale a la red si falta algo: el 422 que volvería no diría más de lo que ya se sabe acá.
    if (Object.keys(found).length > 0) return;

    // Guardar sin cambios sería un `PUT` y una entrada de auditoría que no dicen nada.
    if (!hasCampaignSlotsChanges(values, campaign)) return;

    setConfirmation(campaignSlotsImpact(values, campaign));
  }

  function confirm() {
    void send(buildCampaignSlotsUpdate(values, campaign)).then((saved) => {
      // `undefined` es el envío que falló o se canceló: el error ya quedó en el estado de
      // `useAsyncAction` y los valores se conservan para corregir sin volver a elegir todo. El aviso
      // también se queda abierto, que es donde está el botón para reintentar.
      if (saved === undefined) return;

      setConfirmation(null);
      onSaved(saved);
    });
  }

  return {
    values,
    errors,
    formError: serverField === null ? serverError : null,
    submitErrorMessage: serverError?.message ?? null,
    isSubmitting: state.status === "submitting",
    hasChanges: hasCampaignSlotsChanges(values, campaign),
    confirmation,
    setField,
    submit,
    confirm,
    cancelConfirmation: () => setConfirmation(null),
  };
}
