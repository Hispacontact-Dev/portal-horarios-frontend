"use client";

import { useId, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/ErrorState";
import { Input } from "@/components/ui/Input";
import { WEEKDAY_LABELS, WEEKDAY_ORDER } from "@/lib/utils/constants";
import { toISODate } from "@/lib/utils/week";

import { useShiftTemplateForm } from "../../hooks/useShiftTemplateForm";
import { useShiftTemplatePropagation } from "../../hooks/useShiftTemplatePropagation";
import type { ShiftTemplate } from "../../types/shift";
import {
  formatShiftDuration,
  shiftTemplateDurationMinutes,
} from "../../utils/shiftTemplatesFilters";
import {
  hasWeekday,
  MAX_SHIFT_TEMPLATE_NAME_LENGTH,
  shiftChangedFromTemplate,
  suggestedCopyName,
  valuesFromShiftTemplate,
  type OperatingRange,
  type ShiftTemplateFormValues,
} from "../../utils/shiftTemplateForm";
import {
  emptyPropagationValues,
  PROPAGATION_WEEKS,
  validatePropagation,
  type ShiftPropagationTarget,
  type ShiftTemplatePropagationErrors,
  type ShiftTemplatePropagationValues,
} from "../../utils/shiftTemplatePropagation";
import { AgentMultiSelect } from "../shared/AgentMultiSelect";
import { ShiftTemplatePropagationPreview } from "./ShiftTemplatePropagationPreview";

/**
 * El alta, el duplicado y la edición de un turno de la biblioteca (T-032, T-034, T-035).
 *
 * **Los tres son el mismo formulario** porque los tres editan los mismos cuatro valores y el backend
 * los valida igual. Lo que cambia es el envío —`POST /turnos` en los dos primeros, `PUT
 * /turnos/{id}` en el tercero— y lo que el formulario promete al guardar, que es lo que dice el
 * copy de cada modo.
 *
 * **No tiene campo de campaña**, y no es un olvido: la plantilla no tiene `campaign_id` y vale para
 * todas. La campaña activa aparece una sola vez, en el aviso de horario, y ahí informa sin bloquear.
 *
 * **No tiene campo de duración**: se deriva de la entrada y la salida, así que se muestra y no se
 * tipea (`types/shift.ts`).
 *
 * **No tiene descansos intradía.** El desglose de T-032 los pide y el backend ya los acepta, pero el
 * módulo todavía no los modela (ver `utils/shiftTemplateForm.ts`). Mostrar acá controles de break y
 * almuerzo que no se guardan sería prometer una configuración inexistente, igual que el selector de
 * color que `AbsenceStatusForm` deliberadamente no tiene.
 */
interface ShiftTemplateFormProps {
  /** La biblioteca ya cargada, para avisar del nombre repetido antes de mandar. */
  siblings: readonly ShiftTemplate[];
  /** El horario operativo de la campaña activa, o `null` si no hay ninguna resuelta. */
  operatingRange: OperatingRange | null;
  /**
   * La campaña activa, o `null` si no hay ninguna resuelta.
   *
   * El alta no la necesita —la plantilla vale para todas—, pero la propagación de T-035 sí: el
   * selector de agentes y `GET /programacion` trabajan dentro de una campaña. Sin campaña resuelta,
   * el formulario no ofrece reprogramar.
   */
  campaignId: string | null;
  onSaved: (template: ShiftTemplate) => void;
  onCancel: () => void;
  /**
   * La plantilla que se está duplicando (T-034), o `undefined` en un alta desde cero.
   *
   * **No cambia lo que hace el formulario**, que sigue siendo un `POST /turnos`: solo precarga la
   * jornada y propone un nombre libre. Por eso la copia es independiente del original.
   */
  source?: ShiftTemplate;
  /**
   * La plantilla que se está editando (T-035), o `undefined` si no es una edición.
   *
   * Excluyente con `source`: duplicar crea una copia y editar modifica el original, así que no hay
   * un modo que haga las dos cosas. Quien lo abre manda una o la otra.
   */
  template?: ShiftTemplate;
}

const LABEL_CLASS = "flex flex-col gap-1.5 text-[13px] text-[var(--text)]";
const HINT_CLASS = "text-[12px] text-[var(--neutral-700)]";
const FIELD_ERROR_CLASS = "text-xs text-[var(--accent-800)]";

/** Los tres modos del formulario, que son los tres envíos posibles. */
type ShiftTemplateFormMode = "create" | "duplicate" | "edit";

// El botón nombra la acción y no dice "Guardar" a secas: es lo que distingue crear una copia de
// modificar el original, que desde el formulario lleno se ven igual.
const SUBMIT_LABEL: Record<ShiftTemplateFormMode, string> = {
  create: "Crear turno",
  duplicate: "Duplicar turno",
  edit: "Guardar cambios",
};

const SUBMITTING_LABEL: Record<ShiftTemplateFormMode, string> = {
  create: "Creando…",
  duplicate: "Duplicando…",
  edit: "Guardando…",
};

export function ShiftTemplateForm({
  siblings,
  operatingRange,
  campaignId,
  onSaved,
  onCancel,
  source,
  template,
}: ShiftTemplateFormProps) {
  // Se calcula una vez, en el primer render, porque es con lo que el formulario arranca: recalcularlo
  // al recargar la biblioteca cambiaría el nombre debajo de quien lo está editando.
  //
  // La edición arranca con el nombre tal cual está guardado; el duplicado, con uno libre propuesto.
  // Es la única diferencia entre los dos: los dos precargan la misma jornada.
  const [initialValues] = useState<ShiftTemplateFormValues | undefined>(() => {
    if (template !== undefined) return valuesFromShiftTemplate(template, template.name);
    if (source !== undefined) {
      return valuesFromShiftTemplate(source, suggestedCopyName(source.name, siblings));
    }
    return undefined;
  });
  const form = useShiftTemplateForm({
    siblings,
    operatingRange,
    onSaved: handleTemplateSaved,
    ...(initialValues === undefined ? {} : { initialValues }),
    ...(template === undefined ? {} : { template }),
  });
  // Hoy, una vez: es el piso de la fecha desde la que se reprograma, y recalcularlo por render no
  // cambiaría nada salvo a la medianoche, con el formulario abierto.
  const [today] = useState(() => toISODate(new Date()));
  const [scopeValues, setScopeValues] = useState<ShiftTemplatePropagationValues>(() =>
    emptyPropagationValues(today),
  );
  const [scopeErrors, setScopeErrors] = useState<ShiftTemplatePropagationErrors>({});
  // En qué paso está la edición con propagación: el formulario, o la confirmación del impacto.
  const [stage, setStage] = useState<"form" | "review">("form");
  // La plantilla que ya se guardó, cuando el aviso de cierre quedó esperando a que termine el lote.
  const [savedTemplate, setSavedTemplate] = useState<ShiftTemplate | null>(null);
  // La cadena vacía nunca viaja: sin campaña resuelta el formulario no ofrece reprogramar, así que
  // `review` no se llama. El hook pide una campaña porque `GET /programacion` la exige.
  const propagation = useShiftTemplatePropagation(campaignId ?? "");
  const baseId = useId();
  const isDuplicating = source !== undefined;
  const isEditing = template !== undefined;
  const mode: ShiftTemplateFormMode = isEditing ? "edit" : isDuplicating ? "duplicate" : "create";

  const titleId = `${baseId}-title`;
  const nameErrorId = `${baseId}-name-error`;
  const startErrorId = `${baseId}-start-error`;
  const endErrorId = `${baseId}-end-error`;
  const weekdaysErrorId = `${baseId}-weekdays-error`;
  const scopeName = `${baseId}-scope`;
  const fromErrorId = `${baseId}-from-error`;

  // La misma derivación que pinta la tabla de la biblioteca, así que lo que se ve antes de guardar es
  // exactamente lo que se va a ver en la fila. `null` mientras la jornada esté incompleta o invertida.
  const durationMinutes = shiftTemplateDurationMinutes(form.values);

  // La jornada cambió respecto de lo guardado: es lo único que hay para propagar, porque la
  // asignación guarda horas y días, no el nombre del turno.
  const shiftChanged = template !== undefined && shiftChangedFromTemplate(form.values, template);
  const isPropagating = isEditing && scopeValues.scope === "propagate";

  /**
   * Lo que se le pide a la propagación: la jornada nueva y a quiénes alcanza.
   *
   * Se arma al revisar y al confirmar con los mismos valores, porque entre los dos pasos los campos
   * ya no se pueden tocar: en la confirmación el formulario no está en pantalla.
   */
  function buildTarget(): ShiftPropagationTarget {
    return {
      agentIds: scopeValues.agentIds,
      from: scopeValues.from,
      start: form.values.start,
      end: form.values.end,
      weekdays: form.values.weekdays,
    };
  }

  function handleTemplateSaved(saved: ShiftTemplate) {
    // Con propagación el aviso de cierre espera: cerrar acá dejaría el lote corriendo sin que nadie
    // vea a quiénes alcanzó ni quiénes quedaron afuera.
    if (isPropagating) {
      setSavedTemplate(saved);
      return;
    }
    onSaved(saved);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!isPropagating) {
      void form.submit();
      return;
    }

    // La jornada se valida antes de revisar: el impacto de un horario invertido no significa nada, y
    // los mensajes de campo no se ven desde el paso de confirmación.
    const isComplete = form.validate();
    const found = validatePropagation(scopeValues, today);
    setScopeErrors(found);
    if (!isComplete || Object.keys(found).length > 0) return;

    setStage("review");
    void propagation.review(buildTarget());
  }

  function handleBackToForm() {
    propagation.reset();
    setStage("form");
  }

  async function handleConfirm() {
    // El `PUT` no se repite: si la plantilla ya quedó guardada, lo que falta es solo el lote. Es el
    // caso del reintento después de una reprogramación que falló sin escribir ninguna semana.
    const saved = savedTemplate !== null ? savedTemplate : await form.submit();
    // El guardado falló: los mensajes cuelgan de los campos, así que hay que volver a verlos. La
    // reprogramación no sale, porque la jornada nueva todavía no quedó guardada en ningún lado.
    if (saved === undefined) {
      setStage("form");
      return;
    }
    await propagation.propagate(saved.id, buildTarget());
  }

  /**
   * Cierra sin terminar, que no es lo mismo que cerrar sin haber hecho nada.
   *
   * Con la plantilla ya guardada hay que avisar igual: `onSaved` es lo que recarga la biblioteca, y
   * sin eso la tabla seguiría mostrando el horario viejo de algo que el backend ya cambió.
   */
  function handleCancel() {
    if (savedTemplate !== null) onSaved(savedTemplate);
    else onCancel();
  }

  function handleCloseAfterPropagation() {
    // `savedTemplate` siempre está puesto: al panel del resultado se llega después de que el `PUT`
    // confirmó. El `onCancel` es la salida de emergencia, para que el botón cierre igual.
    if (savedTemplate === null) onCancel();
    else onSaved(savedTemplate);
  }

  function setScopeField<K extends keyof ShiftTemplatePropagationValues>(
    field: K,
    value: ShiftTemplatePropagationValues[K],
  ) {
    setScopeValues((prev) => ({ ...prev, [field]: value }));
    // El mensaje del alcance se va al tocarlo, igual que los de los campos de la jornada.
    setScopeErrors({});
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="panel max-h-[85vh] w-[min(92vw,520px)] overflow-y-auto bg-[var(--bg)] px-[22px] py-5"
    >
      <h2 id={titleId} className="font-heading text-[22px] font-semibold uppercase leading-none">
        {stage === "review"
          ? propagation.applied !== null
            ? "Turno reprogramado"
            : "Revisar el impacto"
          : isEditing
            ? "Editar turno"
            : isDuplicating
              ? "Duplicar turno"
              : "Nuevo turno"}
      </h2>

      {stage === "review" && template !== undefined ? (
        <ShiftTemplatePropagationPreview
          templateName={form.values.name.trim() === "" ? template.name : form.values.name.trim()}
          previous={{ start: template.start, end: template.end, weekdays: template.weekdays }}
          next={{ start: form.values.start, end: form.values.end, weekdays: form.values.weekdays }}
          from={scopeValues.from}
          agentCount={scopeValues.agentIds.length}
          isReviewing={propagation.isReviewing}
          preview={propagation.preview}
          // El botón queda en "Guardando…" durante las dos escrituras: la plantilla y el lote son
          // dos llamadas, pero para quien confirma son una sola acción.
          isPropagating={form.isSubmitting || propagation.isPropagating}
          applied={propagation.applied}
          savedAlready={savedTemplate !== null}
          // El del lote primero: si el `PUT` hubiera fallado, este paso ya habría vuelto al
          // formulario, así que lo que puede quedar acá es el error de la reprogramación.
          error={propagation.error ?? form.formError}
          onBack={handleBackToForm}
          onConfirm={() => void handleConfirm()}
          onClose={handleCloseAfterPropagation}
        />
      ) : (
        <>
      {/* La copia se explica como lo que es: un turno nuevo con los valores de otro. Decirlo evita la
          duda de si queda atado al original, que es justo lo que el "hecho cuando" de T-034 pide.
          **Enumera los tres campos en vez de decir "la jornada"**, y no es un rodeo: la plantilla
          guarda además `breaks` —que el módulo ya lee desde T-039— y `campaign_id`, y este
          formulario no configura ninguno de los dos, así que la copia no los arrastra: nace sin
          descansos intradía. Prometer "la jornada" prometería los descansos. No se nombran
          los que faltan porque esta pantalla no los muestra: nombrar un campo invisible no le dice
          nada a quien duplica. Ver el pendiente de T-032. */}
      <p className={`mt-1.5 ${HINT_CLASS}`}>
        {isEditing
          ? isPropagating
            ? "Se cambia el turno de la biblioteca y, además, se reprograma a los agentes que elijas desde una fecha."
            : "Se cambia el turno de la biblioteca. Lo ya programado no se toca: cada agente-día guarda sus propias horas."
          : isDuplicating
            ? `Se crea un turno nuevo con la entrada, la salida y los días de ${source.name}. Queda independiente: cambiar o desactivar el original no lo toca.`
            : "Se agrega a la biblioteca de todas las campañas y queda activo para asignar."}
      </p>

      <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-4" noValidate>
        {/* El error que no es de ningún campo: permiso, red, o una respuesta fuera de contrato. */}
        {form.formError !== null && <ErrorState message={form.formError.message} />}

        <label className={LABEL_CLASS}>
          Nombre
          <Input
            value={form.values.name}
            onChange={(event) => form.setField("name", event.target.value)}
            disabled={form.isSubmitting}
            maxLength={MAX_SHIFT_TEMPLATE_NAME_LENGTH}
            aria-invalid={form.errors.name !== undefined}
            aria-describedby={form.errors.name === undefined ? undefined : nameErrorId}
            placeholder="Mañana, Tarde, Fin de semana…"
          />
          {form.errors.name !== undefined && (
            <span id={nameErrorId} className={FIELD_ERROR_CLASS}>
              {form.errors.name}
            </span>
          )}
        </label>

        <div className="flex flex-wrap items-start gap-x-4 gap-y-3 border-t border-[var(--divider)] pt-4">
          {/* `type="time"` da el formato "HH:MM" del contrato y el teclado de hora en móvil, sin
              tener que validar lo tipeado carácter por carácter. */}
          <label className={`${LABEL_CLASS} min-w-[120px] flex-1`}>
            Entrada
            <Input
              type="time"
              value={form.values.start}
              onChange={(event) => form.setField("start", event.target.value)}
              disabled={form.isSubmitting}
              aria-invalid={form.errors.start !== undefined}
              aria-describedby={form.errors.start === undefined ? undefined : startErrorId}
            />
            {form.errors.start !== undefined && (
              <span id={startErrorId} className={FIELD_ERROR_CLASS}>
                {form.errors.start}
              </span>
            )}
          </label>

          <label className={`${LABEL_CLASS} min-w-[120px] flex-1`}>
            Salida
            <Input
              type="time"
              value={form.values.end}
              onChange={(event) => form.setField("end", event.target.value)}
              disabled={form.isSubmitting}
              aria-invalid={form.errors.end !== undefined}
              aria-describedby={form.errors.end === undefined ? undefined : endErrorId}
            />
            {form.errors.end !== undefined && (
              <span id={endErrorId} className={FIELD_ERROR_CLASS}>
                {form.errors.end}
              </span>
            )}
          </label>

          {/* La duración no se guarda: se deriva. Va como texto y no como campo porque no hay nada
              que elegir, y se anuncia con `aria-live` para que el cambio al tipear la hora llegue a
              un lector de pantalla sin tener que ir a buscarlo. */}
          <div className={`${LABEL_CLASS} min-w-[120px] flex-1`}>
            Duración
            <output aria-live="polite" className="text-[13px] font-medium leading-[38px]">
              {durationMinutes === null ? "—" : formatShiftDuration(durationMinutes)}
            </output>
          </div>
        </div>

        <fieldset className="border-t border-[var(--divider)] pt-4">
          <legend className="mb-2 text-[13px] text-[var(--text)]">Días de programación</legend>

          {/* Casillas y no un multi-select: son siete opciones fijas y se eligen varias, así que
              verlas todas a la vez ahorra abrir una lista. La operación cubre el fin de semana, así
              que sábado y domingo están y nacen desmarcados. */}
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {WEEKDAY_ORDER.map((day) => (
              <label
                key={day}
                className="flex items-center gap-1.5 text-[13px] text-[var(--text)]"
              >
                <input
                  type="checkbox"
                  checked={hasWeekday(form.values, day)}
                  onChange={() => form.toggleDay(day)}
                  disabled={form.isSubmitting}
                  aria-describedby={
                    form.errors.weekdays === undefined ? undefined : weekdaysErrorId
                  }
                />
                {WEEKDAY_LABELS[day]}
              </label>
            ))}
          </div>

          {form.errors.weekdays !== undefined && (
            <span id={weekdaysErrorId} className={`mt-1.5 block ${FIELD_ERROR_CLASS}`}>
              {form.errors.weekdays}
            </span>
          )}
        </fieldset>

        {/* El alcance solo existe al editar: en un alta no hay nada asignado todavía que propagar.
            Son dos opciones excluyentes y por eso van como radios, no como un interruptor: el
            alcance por omisión —solo el turno— es una opción con nombre y no "lo que pasa si no
            tocás nada". */}
        {isEditing && (
          <fieldset className="border-t border-[var(--divider)] pt-4">
            <legend className="mb-2 text-[13px] text-[var(--text)]">Alcance del cambio</legend>

            <div className="flex flex-col gap-2.5">
              <label className="flex items-start gap-2 text-[13px] text-[var(--text)]">
                <input
                  type="radio"
                  name={scopeName}
                  checked={scopeValues.scope === "template"}
                  onChange={() => setScopeField("scope", "template")}
                  disabled={form.isSubmitting}
                  className="mt-1"
                />
                <span>
                  Solo el turno de la biblioteca
                  <span className={`block ${HINT_CLASS}`}>
                    Las semanas ya programadas no cambian: cada agente-día guarda sus propias horas.
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2 text-[13px] text-[var(--text)]">
                <input
                  type="radio"
                  name={scopeName}
                  checked={scopeValues.scope === "propagate"}
                  onChange={() => setScopeField("scope", "propagate")}
                  disabled={form.isSubmitting || campaignId === null}
                  className="mt-1"
                />
                <span>
                  También reprogramar agentes ya asignados
                  {/* Sin campaña no se ofrece, y se dice por qué: los agentes y su programación se
                      consultan por campaña, así que no hay dónde ir a buscar el impacto. */}
                  <span className={`block ${HINT_CLASS}`}>
                    {campaignId === null
                      ? "Hace falta una campaña activa: los agentes y su programación se consultan por campaña."
                      : "Se eligen los agentes y desde qué fecha. Antes de guardar se muestra a quiénes alcanza."}
                  </span>
                </span>
              </label>
            </div>

            {isPropagating && (
              <div className="mt-3 flex flex-col gap-3 border-t border-[var(--divider)] pt-3">
                {/* Renombrar no se propaga, y no es una limitación: la asignación guarda horas y
                    días literales, no el nombre del turno. Sin cambio de jornada no hay nada que
                    reprogramar, así que se dice y el botón queda sin nada que hacer. */}
                {!shiftChanged && (
                  <p
                    role="status"
                    className="rounded border border-[var(--divider)] bg-[var(--accent-100)] px-3 py-2 text-[12px] text-[var(--text)]"
                  >
                    El horario y los días no cambiaron: no hay nada que reprogramar. Cambiá la
                    entrada, la salida o los días, o guardá solo el turno de la biblioteca.
                  </p>
                )}

                <label className={`${LABEL_CLASS} max-w-[220px]`}>
                  Reprogramar desde
                  {/* `min` en hoy: la reprogramación va hacia adelante, que es la misma ventana que
                      cuenta la columna de agentes de la biblioteca. El control lo impide y
                      `validatePropagation` lo vuelve a chequear, porque el `min` de un campo de
                      fecha no lo respetan todos los navegadores al tipear. */}
                  <Input
                    type="date"
                    value={scopeValues.from}
                    min={today}
                    onChange={(event) => setScopeField("from", event.target.value)}
                    disabled={form.isSubmitting}
                    aria-invalid={scopeErrors.from !== undefined}
                    aria-describedby={scopeErrors.from === undefined ? undefined : fromErrorId}
                  />
                  {scopeErrors.from !== undefined && (
                    <span id={fromErrorId} className={FIELD_ERROR_CLASS}>
                      {scopeErrors.from}
                    </span>
                  )}
                </label>

                <p className={HINT_CLASS}>
                  Se revisan {PROPAGATION_WEEKS} semanas desde esa fecha, y solo se reprograman las
                  que están en construcción.
                </p>

                <div className="flex flex-col gap-1.5">
                  <span className="text-[13px] text-[var(--text)]">Agentes a reprogramar</span>
                  <AgentMultiSelect
                    campaignId={campaignId}
                    value={scopeValues.agentIds}
                    onChange={(agentIds) => setScopeField("agentIds", agentIds)}
                  />
                  {scopeErrors.agentIds !== undefined && (
                    <span className={FIELD_ERROR_CLASS}>{scopeErrors.agentIds}</span>
                  )}
                </div>
              </div>
            )}
          </fieldset>
        )}

        {/* El aviso del horario fuera de la operación de la campaña activa. No bloquea el guardado:
            la plantilla sirve a todas las campañas, así que la activa informa pero no veta. Por eso
            es `role="status"` y no `role="alert"`. */}
        {form.warning !== null && (
          <p
            role="status"
            className="rounded border border-[var(--divider)] bg-[var(--accent-100)] px-3 py-2 text-[12px] text-[var(--text)]"
          >
            {form.warning}
          </p>
        )}

        <div className="flex items-center justify-end gap-2.5 border-t border-[var(--divider)] pt-4">
          <Button
            type="button"
            variant="secondary"
            onClick={handleCancel}
            disabled={form.isSubmitting}
          >
            Cancelar
          </Button>
          <Button
            type="submit"
            disabled={form.isSubmitting || (isPropagating && !shiftChanged)}
          >
            {isPropagating
              ? "Revisar el impacto"
              : form.isSubmitting
                ? SUBMITTING_LABEL[mode]
                : SUBMIT_LABEL[mode]}
          </Button>
        </div>
      </form>
        </>
      )}
    </div>
  );
}
