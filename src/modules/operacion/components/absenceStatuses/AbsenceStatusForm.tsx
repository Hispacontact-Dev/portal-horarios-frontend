"use client";

import { useId, type FormEvent } from "react";

import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/ErrorState";
import { Input } from "@/components/ui/Input";
import { Switch } from "@/components/ui/Switch";

import { useAbsenceStatusForm } from "../../hooks/useAbsenceStatusForm";
import type { AbsenceStatus } from "../../types/absenceStatus";
import { MAX_ABSENCE_STATUS_NAME_LENGTH } from "../../utils/absenceStatusForm";

/**
 * El alta y la edición de un estado de programación, en el mismo formulario (T-027).
 *
 * **No tiene campo de campaña**, y no es un olvido: el catálogo es global. `GET
 * /estados-programacion` no toma campaña y el índice único del backend no tiene campo de alcance,
 * así que un estado vale para todo el módulo.
 *
 * **No tiene campo de color.** `AbsenceStatus` no lo declara, y en la grilla todos los estados se
 * pintan con el mismo neutro. El ítem del desglose que pide "otros estados con color propio" necesita
 * primero ese campo en el contrato: mostrar acá un selector que no se puede guardar sería prometer
 * una configuración inexistente.
 *
 * **El estado no es un campo.** Nace activo, y retirarlo del catálogo va por `PATCH …/disable`, que
 * es una acción propia de la fila con su confirmación.
 */
interface AbsenceStatusFormProps {
  /** El catálogo ya cargado, para avisar del nombre repetido antes de mandar. */
  siblings: readonly AbsenceStatus[];
  /** El estado que se edita, o `undefined` para dar de alta. */
  status?: AbsenceStatus;
  onSaved: (status: AbsenceStatus) => void;
  onCancel: () => void;
}

const LABEL_CLASS = "flex flex-col gap-1.5 text-[13px] text-[var(--text)]";
const HINT_CLASS = "text-[12px] text-[var(--neutral-700)]";
const FIELD_ERROR_CLASS = "text-xs text-[var(--accent-800)]";

export function AbsenceStatusForm({
  siblings,
  status,
  onSaved,
  onCancel,
}: AbsenceStatusFormProps) {
  const form = useAbsenceStatusForm({ status, siblings, onSaved });
  const baseId = useId();

  const titleId = `${baseId}-title`;
  const nameErrorId = `${baseId}-name-error`;

  const isEdit = form.mode === "edit";

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    form.submit();
  }

  function submitLabel(): string {
    if (form.isSubmitting) return isEdit ? "Guardando…" : "Creando…";
    return isEdit ? "Guardar cambios" : "Crear estado";
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="panel max-h-[85vh] w-[min(92vw,520px)] overflow-y-auto bg-[var(--bg)] px-[22px] py-5"
    >
      <h2 id={titleId} className="font-heading text-[22px] font-semibold uppercase leading-none">
        {isEdit ? "Editar estado" : "Nuevo estado"}
      </h2>

      <p className={`mt-1.5 ${HINT_CLASS}`}>
        {isEdit
          ? "Los estados de programación valen para todas las campañas del módulo."
          : "Se agrega al catálogo de todas las campañas y queda activo."}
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
            maxLength={MAX_ABSENCE_STATUS_NAME_LENGTH}
            aria-invalid={form.errors.name !== undefined}
            aria-describedby={form.errors.name === undefined ? undefined : nameErrorId}
            placeholder="Vacaciones, Incapacidad, Permiso…"
          />
          {form.errors.name !== undefined && (
            <span id={nameErrorId} className={FIELD_ERROR_CLASS}>
              {form.errors.name}
            </span>
          )}
        </label>

        <div className="flex flex-col gap-1.5 border-t border-[var(--divider)] pt-4">
          <div className="flex items-center gap-2.5">
            <Switch
              checked={form.values.blocks_shifts}
              label="Bloquea la asignación de turnos"
              onChange={() => form.setField("blocks_shifts", !form.values.blocks_shifts)}
              disabled={form.isSubmitting}
            />
            <span className="text-[13px] text-[var(--text)]">Bloquea el turno</span>
          </div>
          <span className={HINT_CLASS}>
            {form.values.blocks_shifts
              ? "El agente con este estado no recibe turno ese día: cubre la jornada entera."
              : "El estado convive con el turno del agente y ocupa solo las franjas que se le asignen."}
          </span>
        </div>

        {/* El ítem 3 del desglose de T-027: constante, no configurable. Va como texto y no como un
            interruptor apagado, que invitaría a intentar cambiarlo. El backend lo devuelve como
            `computed_field` fijo en `False` y el tipo lo refleja con `z.literal(false)`. */}
        <p className={`border-t border-[var(--divider)] pt-4 ${HINT_CLASS}`}>
          Ningún estado de programación suma en la cobertura. No es configurable: las franjas que lo
          usen quedan cubiertas por el turno, pero no atendidas.
        </p>

        <div className="flex items-center justify-end gap-2.5 border-t border-[var(--divider)] pt-4">
          <Button type="button" variant="secondary" onClick={onCancel} disabled={form.isSubmitting}>
            Cancelar
          </Button>
          {/* En edición sin cambios queda deshabilitado: un `PUT` que no cambia nada es una
              escritura y una entrada de auditoría de más. */}
          <Button type="submit" disabled={form.isSubmitting || !form.hasChanges}>
            {submitLabel()}
          </Button>
        </div>
      </form>
    </div>
  );
}
