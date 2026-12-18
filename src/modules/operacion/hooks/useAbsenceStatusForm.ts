"use client";

import { useState } from "react";

import type { ClassifiedError } from "@/lib/api/errors";
import { useAsyncAction } from "@/lib/hooks/useAsyncAction";

import { createAbsenceStatus, updateAbsenceStatus } from "../api/absenceStatuses";
import type {
  AbsenceStatus,
  AbsenceStatusCreate,
  AbsenceStatusUpdate,
} from "../types/absenceStatus";
import {
  absenceStatusFormFieldForServerMessage,
  buildAbsenceStatusCreate,
  buildAbsenceStatusUpdate,
  EMPTY_ABSENCE_STATUS_FORM_VALUES,
  hasAbsenceStatusChanges,
  validateAbsenceStatusForm,
  valuesFromAbsenceStatus,
  type AbsenceStatusFormErrors,
  type AbsenceStatusFormField,
  type AbsenceStatusFormValues,
} from "../utils/absenceStatusForm";

/**
 * El alta y la edición de un estado de programación (T-027): lo que se tipeó, lo que falta y el
 * envío.
 *
 * Mismo reparto que `useActivityForm`: las reglas son de `utils/absenceStatusForm.ts`, que se prueba
 * con valores, y el manejo de la escritura lo trae `useAsyncAction`, que ya resuelve el doble click,
 * la clasificación del error y el 401. Este hook es el pegamento y decide de qué campo cuelga cada
 * error del servidor.
 *
 * No tiene paso de confirmación: cambiarle el nombre a un estado no invalida nada de lo ya
 * programado, porque las franjas lo referencian por id. Lo que sí hay que advertir —retirarlo del
 * catálogo— es una acción aparte de la fila.
 *
 * ```tsx
 * const form = useAbsenceStatusForm({ status, siblings: statuses, onSaved: close });
 * ```
 */
export interface UseAbsenceStatusFormOptions {
  /** El estado que se edita, o `undefined` para dar de alta. */
  status?: AbsenceStatus;
  /** El catálogo ya cargado, para avisar del nombre repetido antes de mandar. */
  siblings: readonly AbsenceStatus[];
  /** Se llama con el estado creado o actualizado, después de que el backend confirmó. */
  onSaved: (status: AbsenceStatus) => void;
}

export interface AbsenceStatusFormState {
  mode: "create" | "edit";
  values: AbsenceStatusFormValues;
  /** Un mensaje por campo: lo que falta en el cliente, o lo que el servidor devolvió para ese campo. */
  errors: AbsenceStatusFormErrors;
  /** El error del servidor que no corresponde a ningún campo (permiso, red, contrato). */
  formError: ClassifiedError | null;
  isSubmitting: boolean;
  /** En edición, si hay algo distinto que guardar. En alta, siempre `true`. */
  hasChanges: boolean;
  setField: <K extends AbsenceStatusFormField>(
    field: K,
    value: AbsenceStatusFormValues[K],
  ) => void;
  submit: () => void;
}

/** Lo que viaja al backend, en la forma que lo distingue el envío. */
type AbsenceStatusSubmitInput =
  | { kind: "create"; body: AbsenceStatusCreate }
  | { kind: "edit"; statusId: string; body: AbsenceStatusUpdate };

function submitAbsenceStatus(input: AbsenceStatusSubmitInput): Promise<AbsenceStatus> {
  return input.kind === "create"
    ? createAbsenceStatus(input.body)
    : updateAbsenceStatus(input.statusId, input.body);
}

export function useAbsenceStatusForm({
  status,
  siblings,
  onSaved,
}: UseAbsenceStatusFormOptions): AbsenceStatusFormState {
  const mode = status === undefined ? "create" : "edit";

  const [values, setValues] = useState<AbsenceStatusFormValues>(() =>
    status === undefined ? EMPTY_ABSENCE_STATUS_FORM_VALUES : valuesFromAbsenceStatus(status),
  );
  const [clientErrors, setClientErrors] = useState<AbsenceStatusFormErrors>({});

  const { state, submit: send } = useAsyncAction(submitAbsenceStatus);

  const serverError = state.status === "error" ? state.error : null;
  const serverField =
    serverError === null ? null : absenceStatusFormFieldForServerMessage(serverError.message);

  // Los del cliente pisan a los del servidor: si alguien borró el nombre después del 409, lo que hay
  // que decirle es que el nombre falta, no que estaba repetido.
  const errors: AbsenceStatusFormErrors =
    serverField === null ? clientErrors : { [serverField]: serverError?.message, ...clientErrors };

  function setField<K extends AbsenceStatusFormField>(
    field: K,
    value: AbsenceStatusFormValues[K],
  ) {
    setValues((prev) => ({ ...prev, [field]: value }));
    // El mensaje de ese campo se va al tocarlo: dejarlo mientras se corrige convierte la ayuda en
    // ruido.
    setClientErrors((prev) => {
      if (prev[field] === undefined) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  function submit() {
    const found = validateAbsenceStatusForm(values, { siblings, editingId: status?.id });
    setClientErrors(found);
    // Nada sale a la red si falta algo: el 422 que volvería no diría más de lo que ya se sabe acá.
    if (Object.keys(found).length > 0) return;

    // Editar sin cambios sería un `PUT` y una entrada de auditoría que no dicen nada.
    if (status !== undefined && !hasAbsenceStatusChanges(values, status)) return;

    const input: AbsenceStatusSubmitInput =
      status === undefined
        ? { kind: "create", body: buildAbsenceStatusCreate(values) }
        : {
            kind: "edit",
            statusId: status.id,
            body: buildAbsenceStatusUpdate(values, status),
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
    isSubmitting: state.status === "submitting",
    hasChanges: status === undefined || hasAbsenceStatusChanges(values, status),
    setField,
    submit,
  };
}
