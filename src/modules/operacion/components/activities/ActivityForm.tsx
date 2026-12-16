"use client";

import { useId, type FormEvent } from "react";

import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/ErrorState";
import { Input } from "@/components/ui/Input";
import { Switch } from "@/components/ui/Switch";

import { useActivityForm } from "../../hooks/useActivityForm";
import { opsCellVisual } from "../../theme/cell";
import { ACTIVITY_PALETTE } from "../../theme/palette";
import type { Activity } from "../../types/activity";
import { MAX_ACTIVITY_NAME_LENGTH } from "../../utils/activityForm";
import { ActivityChip } from "../shared/ActivityChip";

/**
 * El alta y la edición de una actividad, en el mismo formulario (T-024).
 *
 * **La campaña entra fija, siempre.** Es la activa del módulo (T-022) y no se ofrece cambiarla, ni
 * siquiera al editar: `activityUpdateSchema` excluye `campaign_id` a propósito, porque mover una
 * actividad de campaña dejaría huérfanas las celdas ya programadas con ella.
 *
 * **El estado no es un campo.** Una actividad nace activa, y retirarla del catálogo va por
 * `PATCH …/disable`, que es una acción propia de la fila con su confirmación.
 *
 * La vista previa no es un cuadradito de color: es el mismo `ActivityChip` con el mismo
 * `opsCellVisual` que pinta la grilla, la leyenda y "Mi horario", así que lo que se ve acá es
 * exactamente la celda que se va a ver allá —incluido el color del texto, que la capa de color
 * calcula por contraste y no se elige.
 */
interface ActivityFormProps {
  /** La campaña donde vive la actividad: la activa del módulo. */
  campaignId: string;
  campaignName: string;
  /** El catálogo ya cargado de esa campaña, para avisar del nombre repetido antes de mandar. */
  siblings: readonly Activity[];
  /** La actividad que se edita, o `undefined` para dar de alta. */
  activity?: Activity;
  onSaved: (activity: Activity) => void;
  onCancel: () => void;
}

const LABEL_CLASS = "flex flex-col gap-1.5 text-[13px] text-[var(--text)]";
const HINT_CLASS = "text-[12px] text-[var(--neutral-700)]";
const FIELD_ERROR_CLASS = "text-xs text-[var(--accent-800)]";

export function ActivityForm({
  campaignId,
  campaignName,
  siblings,
  activity,
  onSaved,
  onCancel,
}: ActivityFormProps) {
  const form = useActivityForm({ campaignId, activity, siblings, onSaved });
  const baseId = useId();

  const titleId = `${baseId}-title`;
  const nameErrorId = `${baseId}-name-error`;
  const colorErrorId = `${baseId}-color-error`;
  const previewId = `${baseId}-preview`;

  const isEdit = form.mode === "edit";
  // El nombre vacío no deja la muestra sin texto: ahí no se vería si el color contrasta, que es
  // justamente lo que la vista previa viene a mostrar.
  const previewName = form.values.name.trim() === "" ? "Sin nombre" : form.values.name.trim();
  const previewVisual = opsCellVisual({ kind: "activity", color: form.values.color });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    form.submit();
  }

  function submitLabel(): string {
    if (form.isSubmitting) return isEdit ? "Guardando…" : "Creando…";
    return isEdit ? "Guardar cambios" : "Crear actividad";
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="panel max-h-[85vh] w-[min(92vw,520px)] overflow-y-auto px-[22px] py-5"
    >
      <h2 id={titleId} className="font-heading text-[22px] font-semibold uppercase leading-none">
        {isEdit ? "Editar actividad" : "Nueva actividad"}
      </h2>

      <p className={`mt-1.5 ${HINT_CLASS}`}>
        {isEdit
          ? `Se configura en ${campaignName}. Las actividades no se mueven de campaña.`
          : `Se agrega al catálogo de ${campaignName} y queda activa.`}
      </p>

      <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-4" noValidate>
        {/* El error que no es de ningún campo: permiso, red, campaña deshabilitada, o una respuesta
            fuera de contrato. */}
        {form.formError !== null && <ErrorState message={form.formError.message} />}

        <label className={LABEL_CLASS}>
          Nombre
          <Input
            value={form.values.name}
            onChange={(event) => form.setField("name", event.target.value)}
            disabled={form.isSubmitting}
            maxLength={MAX_ACTIVITY_NAME_LENGTH}
            aria-invalid={form.errors.name !== undefined}
            aria-describedby={form.errors.name === undefined ? undefined : nameErrorId}
            placeholder="Llamadas, Chat, Capacitación…"
          />
          {form.errors.name !== undefined && (
            <span id={nameErrorId} className={FIELD_ERROR_CLASS}>
              {form.errors.name}
            </span>
          )}
        </label>

        <div className={LABEL_CLASS}>
          <label htmlFor={`${baseId}-color`}>Color</label>
          <div className="flex flex-wrap items-center gap-2.5">
            <Input
              id={`${baseId}-color`}
              value={form.values.color}
              onChange={(event) => form.setField("color", event.target.value)}
              disabled={form.isSubmitting}
              aria-invalid={form.errors.color !== undefined}
              aria-describedby={form.errors.color === undefined ? previewId : colorErrorId}
              placeholder="#2563eb"
              className="w-[120px] font-mono"
            />
            {/* Los cinco tonos de `ACTIVITY_PALETTE` (T-009), que existe para que Planeación tenga
                de dónde elegir. Son una sugerencia, no un cierre: el campo sigue aceptando
                cualquier hex. Validar el contraste de los de afuera es T-025. */}
            <div className="flex items-center gap-1.5">
              {ACTIVITY_PALETTE.map((swatch) => (
                <button
                  key={swatch.key}
                  type="button"
                  onClick={() => form.setField("color", swatch.hex)}
                  disabled={form.isSubmitting}
                  aria-label={`Usar el color ${swatch.label}`}
                  aria-pressed={form.values.color.toLowerCase() === swatch.hex}
                  className="h-6 w-6 rounded border border-[var(--divider)] disabled:opacity-50"
                  style={{ background: swatch.hex }}
                />
              ))}
            </div>
          </div>
          {form.errors.color !== undefined && (
            <span id={colorErrorId} className={FIELD_ERROR_CLASS}>
              {form.errors.color}
            </span>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] text-[var(--text)]">Vista previa en la grilla</span>
          <div id={previewId} className="flex items-center gap-2.5">
            <ActivityChip label={previewName} visual={previewVisual} size="legend" />
            <span className={HINT_CLASS}>
              Así se va a ver la celda al programar y en la leyenda.
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-1.5 border-t border-[var(--divider)] pt-4">
          <div className="flex items-center gap-2.5">
            <Switch
              checked={form.values.counts_for_coverage}
              label="Operativa: suma en la cobertura"
              onChange={() =>
                form.setField("counts_for_coverage", !form.values.counts_for_coverage)
              }
              disabled={form.isSubmitting}
            />
            <span className="text-[13px] text-[var(--text)]">Operativa</span>
          </div>
          <span className={HINT_CLASS}>
            {form.values.counts_for_coverage
              ? "Las franjas programadas con esta actividad suman en la cobertura."
              : "Las franjas con esta actividad no suman en la cobertura: la hora queda cubierta por el turno, pero no atendida."}
          </span>
        </div>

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
