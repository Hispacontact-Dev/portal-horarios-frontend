"use client";

import { useState } from "react";

import type { ClassifiedError } from "@/lib/api/errors";
import { useAsyncAction } from "@/lib/hooks/useAsyncAction";

import { createActivity, updateActivity } from "../api/activities";
import type { Activity, ActivityCreate, ActivityUpdate } from "../types/activity";
import {
  activityColorWarnings,
  activityFormFieldForServerMessage,
  buildActivityCreate,
  buildActivityUpdate,
  EMPTY_ACTIVITY_FORM_VALUES,
  hasActivityChanges,
  validateActivityForm,
  valuesFromActivity,
  type ActivityColorWarning,
  type ActivityFormErrors,
  type ActivityFormField,
  type ActivityFormValues,
} from "../utils/activityForm";

/**
 * El alta y la edición de una actividad (T-024): lo que se tipeó, lo que falta y el envío.
 *
 * Las reglas no viven acá —son de `utils/activityForm.ts`, que se prueba con valores— y el manejo
 * de la escritura tampoco: lo trae `useAsyncAction`, que ya resuelve el doble click, la
 * clasificación del error y el 401. Este hook es el pegamento, y decide **de qué campo cuelga cada
 * error** que contesta el servidor.
 *
 * No tiene paso de confirmación, a diferencia de `useAgentForm`: cambiarle el nombre o el color a
 * una actividad no invalida nada de lo ya programado, porque las celdas la referencian por id y la
 * grilla lee el nombre y el color de este mismo catálogo. Lo que sí hay que advertir —retirarla del
 * catálogo— es una acción aparte de la fila.
 *
 * ```tsx
 * const form = useActivityForm({ campaignId: campaign.id, activity, siblings: activities, onSaved: close });
 * ```
 */
export interface UseActivityFormOptions {
  /** La campaña donde se crea o donde vive la actividad: la activa del módulo (T-022). */
  campaignId: string;
  /** La actividad que se edita, o `undefined` para dar de alta. */
  activity?: Activity;
  /** El catálogo ya cargado de esa campaña, para avisar del nombre repetido antes de mandar. */
  siblings: readonly Activity[];
  /** Se llama con la actividad creada o actualizada, después de que el backend confirmó. */
  onSaved: (activity: Activity) => void;
}

export interface ActivityFormState {
  mode: "create" | "edit";
  values: ActivityFormValues;
  /** Un mensaje por campo: lo que falta en el cliente, o lo que el servidor devolvió para ese campo. */
  errors: ActivityFormErrors;
  /** El error del servidor que no corresponde a ningún campo (permiso, red, contrato). */
  formError: ClassifiedError | null;
  /**
   * Lo que conviene mirar del color antes de guardar, sin impedirlo (T-025).
   *
   * Se recalculan **en cada tecla**, no al enviar como los errores: la advertencia acompaña a la
   * vista previa mientras se elige el color, que es cuando sirve. Advertir recién al apretar
   * Guardar llegaría tarde a decir algo que la celda de muestra ya está mostrando.
   */
  warnings: readonly ActivityColorWarning[];
  isSubmitting: boolean;
  /** En edición, si hay algo distinto que guardar. En alta, siempre `true`. */
  hasChanges: boolean;
  setField: <K extends ActivityFormField>(field: K, value: ActivityFormValues[K]) => void;
  submit: () => void;
}

/** Lo que viaja al backend, en la forma que lo distingue el envío. */
type ActivitySubmitInput =
  | { kind: "create"; campaignId: string; body: ActivityCreate }
  | { kind: "edit"; campaignId: string; activityId: string; body: ActivityUpdate };

function submitActivity(input: ActivitySubmitInput): Promise<Activity> {
  return input.kind === "create"
    ? createActivity(input.body)
    : updateActivity(input.campaignId, input.activityId, input.body);
}

export function useActivityForm({
  campaignId,
  activity,
  siblings,
  onSaved,
}: UseActivityFormOptions): ActivityFormState {
  const mode = activity === undefined ? "create" : "edit";

  const [values, setValues] = useState<ActivityFormValues>(() =>
    activity === undefined ? EMPTY_ACTIVITY_FORM_VALUES : valuesFromActivity(activity),
  );
  const [clientErrors, setClientErrors] = useState<ActivityFormErrors>({});

  const { state, submit: send } = useAsyncAction(submitActivity);

  const serverError = state.status === "error" ? state.error : null;
  // De qué campo cuelga lo que contestó el backend. `null` es un error que no es de ningún campo
  // —403, caída de red, campaña deshabilitada— y se muestra arriba del formulario.
  const serverField =
    serverError === null ? null : activityFormFieldForServerMessage(serverError.message);

  // Los del cliente pisan a los del servidor: si alguien borró el nombre después del 409, lo que hay
  // que decirle es que el nombre falta, no que estaba repetido.
  const errors: ActivityFormErrors =
    serverField === null ? clientErrors : { [serverField]: serverError?.message, ...clientErrors };

  // Derivadas de lo que hay tipeado ahora, no guardadas en estado: no hay nada que sincronizar ni
  // que limpiar al tocar el campo. El cálculo es aritmética sobre el catálogo ya cargado.
  const warnings = activityColorWarnings(values, { siblings, editingId: activity?.id });

  function setField<K extends ActivityFormField>(field: K, value: ActivityFormValues[K]) {
    setValues((prev) => ({ ...prev, [field]: value }));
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
    const found = validateActivityForm(values, { siblings, editingId: activity?.id });
    setClientErrors(found);
    // Nada sale a la red si falta algo: el 422 que volvería no diría más de lo que ya se sabe acá.
    if (Object.keys(found).length > 0) return;

    // Editar sin cambios sería un `PUT` y una entrada de auditoría que no dicen nada.
    if (activity !== undefined && !hasActivityChanges(values, activity)) return;

    const input: ActivitySubmitInput =
      activity === undefined
        ? { kind: "create", campaignId, body: buildActivityCreate(values, campaignId) }
        : {
            kind: "edit",
            campaignId,
            activityId: activity.id,
            body: buildActivityUpdate(values, activity),
          };

    void send(input).then((saved) => {
      // `undefined` es el envío que falló o se canceló: el error ya quedó en el estado de
      // `useAsyncAction` y los valores se conservan para corregir sin volver a tipear todo.
      if (saved !== undefined) onSaved(saved);
    });
  }

  return {
    mode,
    values,
    errors,
    formError: serverField === null ? serverError : null,
    warnings,
    isSubmitting: state.status === "submitting",
    hasChanges: activity === undefined || hasActivityChanges(values, activity),
    setField,
    submit,
  };
}
