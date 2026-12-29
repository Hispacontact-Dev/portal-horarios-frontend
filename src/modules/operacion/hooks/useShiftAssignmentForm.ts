"use client";

import { useState } from "react";

import type { ClassifiedError } from "@/lib/api/errors";
import { useAsyncAction } from "@/lib/hooks/useAsyncAction";

import { assignShift, createShiftTemplate } from "../api/shifts";
import type { Agent } from "../types/agent";
import type { IsoDate, Weekday } from "../types/primitives";
import type { ShiftTemplate } from "../types/shift";
import {
  applyShiftTemplate,
  assignmentOperatingRangeWarning,
  assignmentWeeklyHours,
  buildShiftAssignmentInput,
  buildTemplateFromAssignment,
  contractedHoursNotice,
  EMPTY_SHIFT_ASSIGNMENT_FORM_VALUES,
  selectedTemplateId,
  shiftAssignmentOutcome,
  validateShiftAssignmentForm,
  type ShiftAssignmentFormErrors,
  type ShiftAssignmentFormField,
  type ShiftAssignmentFormValues,
  type ShiftAssignmentOutcome,
} from "../utils/shiftAssignmentForm";
import {
  shiftTemplateFormFieldForServerMessage,
  toggleWeekday,
  type OperatingRange,
} from "../utils/shiftTemplateForm";

/**
 * La asignación individual de un turno (T-036): lo que se eligió, lo que falta, el envío y lo que
 * el lote contestó.
 *
 * Mismo reparto que `useShiftTemplateForm`: las reglas son de `utils/shiftAssignmentForm.ts`, que se
 * prueba con valores, y el manejo de la escritura lo trae `useAsyncAction`, que ya resuelve el doble
 * click, la clasificación del error y el 401.
 *
 * **Guarda el resultado y no cierra nada.** `POST /asignaciones-turno` no es todo o nada: contesta
 * qué quedó asignado y qué se saltó con su motivo (Anexo A §4), así que el envío termina en un
 * `outcome` que el panel muestra. Cerrar al recibir un 200 se llevaría puesto lo único que dice qué
 * pasó con los días que no entraron.
 *
 * **Una asignación por envío.** El cuerpo lleva una sola jornada (`start`, `end`, `weekdays`), así
 * que un agente con turnos distintos por día son varios envíos: `reset` deja el panel listo para el
 * siguiente sin perder el agente ni la semana. Mandar varios en una pasada dejaría un fallo parcial
 * del que no se puede informar con una sola respuesta.
 *
 * ```tsx
 * const form = useShiftAssignmentForm({ agent, templates, operatingRange, onAssigned });
 * ```
 */
export interface UseShiftAssignmentFormOptions {
  /** El agente que recibe el turno. Es fijo: el panel se abre desde su fila. */
  agent: Agent;
  /** La biblioteca ya cargada, para copiar las horas de un turno configurado. */
  templates: readonly ShiftTemplate[];
  /**
   * El horario operativo de la campaña del agente, o `null` si no hay ninguna resuelta.
   *
   * Solo alimenta el aviso: no bloquea el envío, porque el backend acepta la jornada igual (ver
   * `assignmentOperatingRangeWarning`).
   */
  operatingRange: OperatingRange | null;
  /** Se llama cuando el lote dejó el turno asignado en al menos un día. */
  onAssigned: () => void;
  /**
   * Se llama apenas el "guardar como plantilla" creó la plantilla, antes de asignarla.
   *
   * Es para que quien tiene la biblioteca cargada la vuelva a pedir: el selector del panel pasa a
   * mostrar esa plantilla como elegida, y sin recargar sería un id que no está entre las opciones.
   */
  onTemplateCreated: () => void;
}

export interface ShiftAssignmentFormState {
  values: ShiftAssignmentFormValues;
  /** Un mensaje por campo: lo que falta en el cliente, o lo que el servidor devolvió. */
  errors: ShiftAssignmentFormErrors;
  /** El error del servidor (permiso, red, contrato, rango de fechas inválido). */
  formError: ClassifiedError | null;
  /** El aviso del horario fuera de la operación de la campaña, o `null`. No impide asignar. */
  warning: string | null;
  /** La diferencia contra las horas contratadas, o `null`. No impide asignar. */
  hoursNotice: string | null;
  /** Las horas que la semana le deja al agente, o `null` con la jornada incompleta. */
  weeklyHours: number | null;
  isSubmitting: boolean;
  /** Lo que contestó el lote, o `null` mientras no se haya enviado ninguno. */
  outcome: ShiftAssignmentOutcome | null;
  /** La jornada que se envió, para describirla junto al resultado. */
  submitted: ShiftAssignmentFormValues | null;
  /** La plantilla que este panel creó al asignar, o `null` si la jornada no se guardó. */
  createdTemplate: ShiftTemplate | null;
  setField: <K extends ShiftAssignmentFormField>(
    field: K,
    value: ShiftAssignmentFormValues[K],
  ) => void;
  /** Copia las horas y los días de una plantilla de la biblioteca. `""` vuelve a la jornada a medida. */
  selectTemplate: (templateId: string) => void;
  /** Marca o desmarca un día de programación. */
  toggleDay: (day: Weekday) => void;
  /** Asigna la jornada en la semana que arranca en `weekStart`. */
  submit: (weekStart: IsoDate) => void;
  /** Deja el panel listo para otra asignación del mismo agente, sin cerrarlo. */
  reset: () => void;
}

export function useShiftAssignmentForm({
  agent,
  templates,
  operatingRange,
  onAssigned,
  onTemplateCreated,
}: UseShiftAssignmentFormOptions): ShiftAssignmentFormState {
  const [values, setValues] = useState<ShiftAssignmentFormValues>(
    EMPTY_SHIFT_ASSIGNMENT_FORM_VALUES,
  );
  const [clientErrors, setClientErrors] = useState<ShiftAssignmentFormErrors>({});
  const [outcome, setOutcome] = useState<ShiftAssignmentOutcome | null>(null);
  // Los valores tal como se enviaron. No alcanza con `values`: el panel sigue editable después del
  // envío, así que lo que se describe en el resultado tiene que ser la jornada que viajó.
  const [submitted, setSubmitted] = useState<ShiftAssignmentFormValues | null>(null);

  // La plantilla que este panel acaba de crear, o `null`. Sirve para decirlo en el resultado y para
  // que un reintento no la cree de nuevo.
  const [createdTemplate, setCreatedTemplate] = useState<ShiftTemplate | null>(null);

  /**
   * El envío, que son una o dos llamadas.
   *
   * Con "guardar como plantilla" primero se crea la plantilla y después se asigna con su id, porque
   * el backend no tiene una llamada que haga las dos cosas. **Los valores se actualizan apenas la
   * plantilla entra**, antes de esperar la asignación: si la asignación falla, la plantilla ya existe
   * en la biblioteca, y dejar la casilla marcada haría que el reintento intentara crearla otra vez y
   * chocara con su propio 409. Después de crearla, el panel está en el mismo estado que si la
   * plantilla se hubiera elegido del selector.
   *
   * **`retry` de `useAsyncAction` no se expone con este `submitFn`, y no es un olvido:** reenviaría
   * los argumentos del envío fallido, con `saveAsTemplate` todavía en `true`, así que volvería a
   * crear la plantilla y chocaría con su propio 409. El reintento es volver a apretar el botón, que
   * arma el cuerpo con los valores ya actualizados. Si alguien conecta `retry` acá, rompe esa
   * garantía.
   */
  const { state, submit: send } = useAsyncAction(
    async ({ values: sent, weekStart }: { values: ShiftAssignmentFormValues; weekStart: IsoDate }) => {
      let templateId = selectedTemplateId(sent);

      if (sent.saveAsTemplate) {
        const created = await createShiftTemplate(buildTemplateFromAssignment(sent));
        templateId = created.id;
        setCreatedTemplate(created);
        setValues((prev) => ({
          ...prev,
          templateId: created.id,
          saveAsTemplate: false,
          templateName: "",
        }));
        onTemplateCreated();
      }

      return assignShift(buildShiftAssignmentInput(agent.id, sent, weekStart, templateId));
    },
  );

  const serverError = state.status === "error" ? state.error : null;

  // De la asignación, el servidor no cuelga ningún error de un campo: los motivos de negocio vuelven
  // en `skipped`, y lo que falla —permiso, red, rango de fechas— es del envío entero. El único que
  // sí cuelga de un campo viene de la otra llamada: el 409 del nombre repetido de `POST /turnos`,
  // que acá es `templateName`. Se reconoce con el mismo patrón que usa la biblioteca.
  const serverNameError =
    serverError !== null && shiftTemplateFormFieldForServerMessage(serverError.message) === "name"
      ? serverError.message
      : null;

  // Los del cliente pisan a los del servidor: si alguien corrigió el nombre después del 409, lo que
  // hay que decirle es lo que falta ahora, no lo que estaba repetido antes.
  const errors: ShiftAssignmentFormErrors =
    serverNameError === null ? clientErrors : { templateName: serverNameError, ...clientErrors };

  function clearFieldError(field: ShiftAssignmentFormField) {
    setClientErrors((prev) => {
      if (prev[field] === undefined) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  function setField<K extends ShiftAssignmentFormField>(
    field: K,
    value: ShiftAssignmentFormValues[K],
  ) {
    setValues((prev) => ({
      ...prev,
      [field]: value,
      // Tocar la hora a mano desengancha la plantilla: lo que se va a asignar ya no es el turno que
      // el selector muestra elegido, y dejarlo marcado diría que sí.
      ...(field === "start" || field === "end" ? { templateId: "" } : {}),
    }));
    clearFieldError(field);

    // El error del orden cuelga de la salida pero lo puede arreglar la entrada: corregir una sin que
    // se vaya el mensaje de la otra dejaría el panel señalando algo que ya está bien.
    if (field === "start") clearFieldError("end");

    // Destildar "guardar como plantilla" se lleva el error del nombre: el campo deja de existir, y
    // su mensaje quedaría señalando algo que ya no se pide.
    if (field === "saveAsTemplate" && value === false) clearFieldError("templateName");
  }

  function selectTemplate(templateId: string) {
    const template = templates.find((it) => it.id === templateId);
    if (template === undefined) {
      // `""` es la jornada a medida: conserva lo tipeado y solo suelta la plantilla, porque quien
      // vuelve a "a medida" suele querer retocar esas horas, no empezar de cero.
      setValues((prev) => ({ ...prev, templateId: "" }));
      return;
    }

    // Elegir una plantilla apaga "guardar como plantilla" y suelta el nombre: la jornada ya está en
    // la biblioteca, así que guardarla otra vez crearía un duplicado. Y como el bloque de la casilla
    // solo se muestra con jornada a medida, dejarla prendida la escondería prendida: el envío
    // crearía una plantilla con un nombre que nadie ve, o fallaría por un campo invisible.
    setValues((prev) => ({
      ...applyShiftTemplate(prev, template),
      saveAsTemplate: false,
      templateName: "",
    }));
    setClientErrors({});
  }

  function toggleDay(day: Weekday) {
    // También suelta la plantilla: los días elegidos dejaron de ser los suyos.
    setValues((prev) => ({ ...prev, templateId: "", weekdays: toggleWeekday(prev, day) }));
    clearFieldError("weekdays");
  }

  function submit(weekStart: IsoDate) {
    const found = validateShiftAssignmentForm(values, { siblings: templates });
    setClientErrors(found);
    // Nada sale a la red si falta algo: el 422 que volvería no diría más de lo que ya se sabe acá.
    if (Object.keys(found).length > 0) return;

    const sent = values;
    // La plantilla creada es de **este** envío. Sin limpiarla, un envío que ya no guarda nada —por
    // ejemplo el reintento después de que la asignación falló— seguiría diciendo "se guardó en la
    // biblioteca como X" sobre una jornada que no es la que se guardó.
    setCreatedTemplate(null);

    void send({ values: sent, weekStart }).then((result) => {
      // `undefined` es el envío que falló o se canceló: el error ya quedó en el estado de
      // `useAsyncAction` y los valores se conservan para corregir sin volver a elegir todo.
      if (result === undefined) return;

      // Los días pedidos van al lector del resultado: el backend marca al agente como asignado aunque
      // no haya escrito ningún día, y es con esa cuenta que se distingue (ver `shiftAssignmentOutcome`).
      const next = shiftAssignmentOutcome(result, agent.id, sent.weekdays.length);
      setOutcome(next);
      setSubmitted(sent);
      if (next.assigned) onAssigned();
    });
  }

  function reset() {
    setValues(EMPTY_SHIFT_ASSIGNMENT_FORM_VALUES);
    setClientErrors({});
    setOutcome(null);
    setSubmitted(null);
    // La plantilla creada no se "deshace" —quedó en la biblioteca—, pero deja de ser lo que este
    // envío acaba de hacer: la siguiente asignación tiene su propio resultado.
    setCreatedTemplate(null);
  }

  return {
    values,
    errors,
    formError: serverNameError === null ? serverError : null,
    warning: assignmentOperatingRangeWarning(values, operatingRange),
    hoursNotice: contractedHoursNotice(values, agent.weekly_contracted_hours),
    weeklyHours: assignmentWeeklyHours(values),
    isSubmitting: state.status === "submitting",
    outcome,
    submitted,
    createdTemplate,
    setField,
    selectTemplate,
    toggleDay,
    submit,
    reset,
  };
}
