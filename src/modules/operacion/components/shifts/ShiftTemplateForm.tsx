"use client";

import { useId, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/ErrorState";
import { Input } from "@/components/ui/Input";
import { WEEKDAY_LABELS, WEEKDAY_ORDER } from "@/lib/utils/constants";

import { useShiftTemplateForm } from "../../hooks/useShiftTemplateForm";
import type { ShiftTemplate } from "../../types/shift";
import {
  formatShiftDuration,
  shiftTemplateDurationMinutes,
} from "../../utils/shiftTemplatesFilters";
import {
  hasWeekday,
  MAX_SHIFT_TEMPLATE_NAME_LENGTH,
  suggestedCopyName,
  valuesFromShiftTemplate,
  type OperatingRange,
  type ShiftTemplateFormValues,
} from "../../utils/shiftTemplateForm";

/**
 * El alta de un turno de la biblioteca (T-032).
 *
 * **Solo da de alta**: editar es T-035, que arrastra la decisión de qué pasa con lo ya programado.
 *
 * **No tiene campo de campaña**, y no es un olvido: la plantilla no tiene `campaign_id` y vale para
 * todas. La campaña activa aparece una sola vez, en el aviso de horario, y ahí informa sin bloquear.
 *
 * **No tiene campo de duración**: se deriva de la entrada y la salida, así que se muestra y no se
 * tipea (`types/shift.ts`).
 *
 * **No tiene descansos intradía.** El desglose de T-032 los pide, pero `ShiftTemplateCreate` no los
 * admite ni en el backend ni en el módulo: son un campo que falta en el modelo. Mostrar acá controles
 * de break y almuerzo que no se guardan sería prometer una configuración inexistente, igual que el
 * selector de color que `AbsenceStatusForm` deliberadamente no tiene.
 */
interface ShiftTemplateFormProps {
  /** La biblioteca ya cargada, para avisar del nombre repetido antes de mandar. */
  siblings: readonly ShiftTemplate[];
  /** El horario operativo de la campaña activa, o `null` si no hay ninguna resuelta. */
  operatingRange: OperatingRange | null;
  onSaved: (template: ShiftTemplate) => void;
  onCancel: () => void;
  /**
   * La plantilla que se está duplicando (T-034), o `undefined` en un alta desde cero.
   *
   * **No cambia lo que hace el formulario**, que sigue siendo un `POST /turnos`: solo precarga la
   * jornada y propone un nombre libre. Por eso la copia es independiente del original.
   */
  source?: ShiftTemplate;
}

const LABEL_CLASS = "flex flex-col gap-1.5 text-[13px] text-[var(--text)]";
const HINT_CLASS = "text-[12px] text-[var(--neutral-700)]";
const FIELD_ERROR_CLASS = "text-xs text-[var(--accent-800)]";

export function ShiftTemplateForm({
  siblings,
  operatingRange,
  onSaved,
  onCancel,
  source,
}: ShiftTemplateFormProps) {
  // Se calcula una vez, en el primer render, porque es con lo que el formulario arranca: recalcularlo
  // al recargar la biblioteca cambiaría el nombre debajo de quien lo está editando.
  const [initialValues] = useState<ShiftTemplateFormValues | undefined>(() =>
    source === undefined
      ? undefined
      : valuesFromShiftTemplate(source, suggestedCopyName(source.name, siblings)),
  );
  const form = useShiftTemplateForm({
    siblings,
    operatingRange,
    onSaved,
    ...(initialValues === undefined ? {} : { initialValues }),
  });
  const baseId = useId();
  const isDuplicating = source !== undefined;

  const titleId = `${baseId}-title`;
  const nameErrorId = `${baseId}-name-error`;
  const startErrorId = `${baseId}-start-error`;
  const endErrorId = `${baseId}-end-error`;
  const weekdaysErrorId = `${baseId}-weekdays-error`;

  // La misma derivación que pinta la tabla de la biblioteca, así que lo que se ve antes de guardar es
  // exactamente lo que se va a ver en la fila. `null` mientras la jornada esté incompleta o invertida.
  const durationMinutes = shiftTemplateDurationMinutes(form.values);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    form.submit();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="panel max-h-[85vh] w-[min(92vw,520px)] overflow-y-auto px-[22px] py-5"
    >
      <h2 id={titleId} className="font-heading text-[22px] font-semibold uppercase leading-none">
        {isDuplicating ? "Duplicar turno" : "Nuevo turno"}
      </h2>

      {/* La copia se explica como lo que es: un turno nuevo con los valores de otro. Decirlo evita la
          duda de si queda atado al original, que es justo lo que el "hecho cuando" de T-034 pide.
          **Enumera los tres campos en vez de decir "la jornada"**, y no es un rodeo: el backend ya
          guarda `breaks` y `campaign_id` en la plantilla, y el frontend todavía no los modela, así
          que la copia no los arrastra. Prometer "la jornada" prometería los descansos. No se nombran
          los que faltan porque esta pantalla no los muestra: nombrar un campo invisible no le dice
          nada a quien duplica. Ver el pendiente de T-032. */}
      <p className={`mt-1.5 ${HINT_CLASS}`}>
        {isDuplicating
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
          <Button type="button" variant="secondary" onClick={onCancel} disabled={form.isSubmitting}>
            Cancelar
          </Button>
          <Button type="submit" disabled={form.isSubmitting}>
            {form.isSubmitting
              ? isDuplicating
                ? "Duplicando…"
                : "Creando…"
              : isDuplicating
                ? "Duplicar turno"
                : "Crear turno"}
          </Button>
        </div>
      </form>
    </div>
  );
}
