"use client";

import { useState } from "react";

import type { ClassifiedError } from "@/lib/api/errors";
import { useAsyncAction } from "@/lib/hooks/useAsyncAction";

import { createShiftTemplate } from "../api/shifts";
import type { Weekday } from "../types/primitives";
import type { ShiftTemplate } from "../types/shift";
import {
  buildShiftTemplateCreate,
  EMPTY_SHIFT_TEMPLATE_FORM_VALUES,
  operatingRangeWarning,
  shiftTemplateFormFieldForServerMessage,
  toggleWeekday,
  validateShiftTemplateForm,
  type OperatingRange,
  type ShiftTemplateFormErrors,
  type ShiftTemplateFormField,
  type ShiftTemplateFormValues,
} from "../utils/shiftTemplateForm";

/**
 * El alta de un turno (T-032): lo que se tipeó, lo que falta y el envío.
 *
 * Mismo reparto que `useAbsenceStatusForm`: las reglas son de `utils/shiftTemplateForm.ts`, que se
 * prueba con valores, y el manejo de la escritura lo trae `useAsyncAction`, que ya resuelve el doble
 * click, la clasificación del error y el 401. Este hook es el pegamento y decide de qué campo cuelga
 * cada error del servidor.
 *
 * **Solo da de alta.** No tiene modo edición, a diferencia del molde: editar un turno es T-035 y no
 * es un `PUT` más, porque arrastra la decisión de qué pasa con lo ya programado ("propagación
 * controlada"). Meter acá un modo que todavía no sabe propagar daría un formulario que guarda
 * cambios cuyo efecto nadie definió.
 *
 * ```tsx
 * const form = useShiftTemplateForm({ siblings: templates, operatingRange, onSaved: close });
 * ```
 */
export interface UseShiftTemplateFormOptions {
  /** La biblioteca ya cargada, para avisar del nombre repetido antes de mandar. */
  siblings: readonly ShiftTemplate[];
  /**
   * El horario operativo de la campaña activa, o `null` si no hay ninguna resuelta.
   *
   * Solo alimenta el aviso: no bloquea el guardado. La plantilla no tiene campaña, así que la activa
   * informa pero no manda (ver `operatingRangeWarning`).
   */
  operatingRange: OperatingRange | null;
  /** Se llama con el turno creado, después de que el backend confirmó. */
  onSaved: (template: ShiftTemplate) => void;
  /**
   * Con qué valores arranca el formulario. Sin esto, arranca vacío.
   *
   * Es lo que usa el duplicado (T-034): los valores de la plantilla de origen con un nombre libre
   * propuesto. **Sigue siendo un alta**: lo precargado son valores, no una referencia al original,
   * así que lo que se crea es una copia independiente.
   */
  initialValues?: ShiftTemplateFormValues;
}

export interface ShiftTemplateFormState {
  values: ShiftTemplateFormValues;
  /** Un mensaje por campo: lo que falta en el cliente, o lo que el servidor devolvió para ese campo. */
  errors: ShiftTemplateFormErrors;
  /** El error del servidor que no corresponde a ningún campo (permiso, red, contrato). */
  formError: ClassifiedError | null;
  /** El aviso del horario fuera de la operación de la campaña activa, o `null`. No impide guardar. */
  warning: string | null;
  isSubmitting: boolean;
  setField: <K extends ShiftTemplateFormField>(
    field: K,
    value: ShiftTemplateFormValues[K],
  ) => void;
  /** Marca o desmarca un día de programación. */
  toggleDay: (day: Weekday) => void;
  submit: () => void;
}

export function useShiftTemplateForm({
  siblings,
  operatingRange,
  onSaved,
  initialValues,
}: UseShiftTemplateFormOptions): ShiftTemplateFormState {
  // Solo del primer render: el `Modal` no renderiza nada cerrado, así que cada apertura monta el
  // formulario de nuevo y vuelve a leer lo que le toca. Que los valores iniciales cambien en vivo no
  // es un caso: cambiarían bajo lo que alguien está tipeando.
  const [values, setValues] = useState<ShiftTemplateFormValues>(
    initialValues ?? EMPTY_SHIFT_TEMPLATE_FORM_VALUES,
  );
  const [clientErrors, setClientErrors] = useState<ShiftTemplateFormErrors>({});

  const { state, submit: send } = useAsyncAction(createShiftTemplate);

  const serverError = state.status === "error" ? state.error : null;
  const serverField =
    serverError === null ? null : shiftTemplateFormFieldForServerMessage(serverError.message);

  // Los del cliente pisan a los del servidor: si alguien borró el nombre después del 409, lo que hay
  // que decirle es que el nombre falta, no que estaba repetido.
  const errors: ShiftTemplateFormErrors =
    serverField === null ? clientErrors : { [serverField]: serverError?.message, ...clientErrors };

  function clearFieldError(field: ShiftTemplateFormField) {
    // El mensaje de ese campo se va al tocarlo: dejarlo mientras se corrige convierte la ayuda en
    // ruido.
    setClientErrors((prev) => {
      if (prev[field] === undefined) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  function setField<K extends ShiftTemplateFormField>(
    field: K,
    value: ShiftTemplateFormValues[K],
  ) {
    setValues((prev) => ({ ...prev, [field]: value }));
    clearFieldError(field);

    // El error del orden cuelga de la salida pero lo puede arreglar la entrada: corregir una sin que
    // se vaya el mensaje de la otra dejaría el formulario señalando algo que ya está bien.
    if (field === "start") clearFieldError("end");
  }

  function toggleDay(day: Weekday) {
    setValues((prev) => ({ ...prev, weekdays: toggleWeekday(prev, day) }));
    clearFieldError("weekdays");
  }

  function submit() {
    const found = validateShiftTemplateForm(values, { siblings });
    setClientErrors(found);
    // Nada sale a la red si falta algo: el 422 que volvería no diría más de lo que ya se sabe acá.
    if (Object.keys(found).length > 0) return;

    void send(buildShiftTemplateCreate(values)).then((saved) => {
      // `undefined` es el envío que falló o se canceló: el error ya quedó en el estado de
      // `useAsyncAction` y los valores se conservan para corregir sin volver a tipear todo.
      if (saved !== undefined) onSaved(saved);
    });
  }

  return {
    values,
    errors,
    formError: serverField === null ? serverError : null,
    warning: operatingRangeWarning(values, operatingRange),
    isSubmitting: state.status === "submitting",
    setField,
    toggleDay,
    submit,
  };
}
