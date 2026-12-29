"use client";

import { useState } from "react";

import type { ClassifiedError } from "@/lib/api/errors";
import { useAsyncAction } from "@/lib/hooks/useAsyncAction";

import { createActivity, updateActivity } from "../api/activities";
import type { Activity, ActivityCreate, ActivityUpdate } from "../types/activity";
import { useActivityUsage, type ActivityUsage } from "./useActivityUsage";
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
 * **Confirma un solo cambio: el de "Operativa"** (T-029, punto 3 del desglose). El nombre y el color
 * no invalidan nada de lo ya programado —las celdas referencian la actividad por id y la grilla lee
 * el nombre y el color de este mismo catálogo—, pero dar vuelta `counts_for_coverage` cambia la
 * cobertura de todas las semanas ya armadas con ella, sin tocar una sola celda. Por eso ese cambio
 * se advierte con los conteos antes de guardar, y los otros dos siguen yendo directo. Retirarla del
 * catálogo es una acción aparte de la fila.
 *
 * Advierte, no bloquea: quien mira la pantalla es quien sabe si el interruptor estaba mal cargado,
 * y el cambio no pierde ninguna celda. Mismo criterio que `AgentEditConfirmation`.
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

/** Lo que hay que poner a la vista antes de dar vuelta el interruptor de "Operativa" (T-029). */
export interface ActivityFormConfirmation {
  /** Qué tiene programado la actividad en las semanas en construcción de la ventana. */
  usage: ActivityUsage;
  /** Hacia dónde va el interruptor: `true` pasa a sumar en la cobertura, `false` deja de sumar. */
  nextCountsForCoverage: boolean;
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
  /** Se está averiguando qué toca el cambio de "Operativa"; el guardado espera esa respuesta. */
  isCheckingUsage: boolean;
  /** Lo que hay que confirmar, o `null` si no hay nada pendiente. */
  confirmation: ActivityFormConfirmation | null;
  /** En edición, si hay algo distinto que guardar. En alta, siempre `true`. */
  hasChanges: boolean;
  setField: <K extends ActivityFormField>(field: K, value: ActivityFormValues[K]) => void;
  /** Valida y guarda, o pide confirmación si el cambio de "Operativa" toca algo ya programado. */
  submit: () => void;
  /** Guarda lo que la confirmación estaba mostrando. */
  confirm: () => void;
  /** Vuelve al formulario sin guardar. */
  cancelConfirmation: () => void;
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
  const [confirmation, setConfirmation] = useState<ActivityFormConfirmation | null>(null);

  const { state, submit: send } = useAsyncAction(submitActivity);
  const usage = useActivityUsage(campaignId);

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
    // Lo que se había revisado dejó de ser lo que se va a guardar.
    usage.reset();
    // El mensaje de ese campo se va al tocarlo: dejarlo mientras se corrige convierte la ayuda en
    // ruido. El resto de los campos conserva el suyo.
    setClientErrors((prev) => {
      if (prev[field] === undefined) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  function sendValues() {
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
      if (saved !== undefined) {
        setConfirmation(null);
        onSaved(saved);
      }
    });
  }

  function submit() {
    const found = validateActivityForm(values, { siblings, editingId: activity?.id });
    setClientErrors(found);
    // Nada sale a la red si falta algo: el 422 que volvería no diría más de lo que ya se sabe acá.
    if (Object.keys(found).length > 0) return;

    if (activity === undefined) {
      // Un alta no tiene nada programado todavía: no hay nada que advertir.
      sendValues();
      return;
    }

    // Editar sin cambios sería un `PUT` y una entrada de auditoría que no dicen nada.
    if (!hasActivityChanges(values, activity)) return;

    // El nombre y el color no cambian lo que ya está programado: las celdas referencian la actividad
    // por id y la grilla lee los dos de este mismo catálogo. Van directo.
    if (values.counts_for_coverage === activity.counts_for_coverage) {
      sendValues();
      return;
    }

    // Dar vuelta el interruptor sí: las celdas no se mueven, pero todas las que ya estén programadas
    // empiezan —o dejan— de sumar en la cobertura de esas semanas. Se revisa antes de mandar.
    void usage.check(activity.id).then((checked) => {
      // `null` es la revisión que se canceló porque se tocó un campo mientras corría: lo que se iba
      // a guardar ya no es esto, así que no se guarda ni se confirma nada. Quien tocó el campo
      // vuelve a apretar Guardar cuando termine.
      if (checked === null) return;

      // Sin nada programado y con la ventana entera leída no hay nada que advertir, y un paso de
      // confirmación vacío solo agrega un clic. Igual se guarda.
      if (checked.cells === 0 && checked.uncheckedWeeks === 0) {
        sendValues();
        return;
      }
      setConfirmation({ usage: checked, nextCountsForCoverage: values.counts_for_coverage });
    });
  }

  return {
    mode,
    values,
    errors,
    formError: serverField === null ? serverError : null,
    warnings,
    isSubmitting: state.status === "submitting",
    isCheckingUsage: usage.isChecking,
    confirmation,
    hasChanges: activity === undefined || hasActivityChanges(values, activity),
    setField,
    submit,
    confirm: sendValues,
    cancelConfirmation: () => setConfirmation(null),
  };
}
