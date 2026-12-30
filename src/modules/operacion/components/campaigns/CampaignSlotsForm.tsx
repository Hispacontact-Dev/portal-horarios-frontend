"use client";

import { useId, type FormEvent } from "react";

import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/ErrorState";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";

import { useCampaignSlotsForm } from "../../hooks/useCampaignSlotsForm";
import type { Campaign } from "../../types/campaign";
import {
  campaignSlotsSummary,
  DEFAULT_CAMPAIGN_SLOTS,
  SLOT_MINUTES_OPTIONS,
} from "../../utils/campaignSlotsForm";
import { CampaignSlotsConfirmation } from "./CampaignSlotsConfirmation";

/**
 * El rango operativo y el intervalo de franja de una campaña (T-028).
 *
 * **Se monta solo con permiso de escritura**: la configuración vigente la muestra la vista como
 * texto para todo el mundo, así que un formulario deshabilitado no agregaría información y sí
 * invitaría a intentar cambiar algo que el backend va a rechazar con 403.
 *
 * **El guardado pasa siempre por la confirmación**, que reemplaza al formulario en el mismo panel:
 * lo que el cambio afecta no se ve acá sino en la programación de cada semana, y volver atrás tiene
 * que devolver los valores tal como se estaban tipeando.
 *
 * El intervalo es un desplegable de 15, 30 o 60 minutos (desglose de T-028) y no un campo numérico,
 * aunque el contrato acepte cualquier entero positivo: la lista de valores vive en
 * `utils/campaignSlotsForm.ts`, no acá.
 */
interface CampaignSlotsFormProps {
  campaign: Campaign;
  /** Se llama con la campaña que contestó el backend, ya con la configuración nueva. */
  onSaved: (campaign: Campaign) => void;
  onCancel: () => void;
}

const LABEL_CLASS = "flex flex-col gap-1.5 text-[13px] text-[var(--text)]";
const HINT_CLASS = "text-[12px] text-[var(--neutral-700)]";
const FIELD_ERROR_CLASS = "text-xs text-[var(--accent-800)]";

export function CampaignSlotsForm({ campaign, onSaved, onCancel }: CampaignSlotsFormProps) {
  const form = useCampaignSlotsForm({ campaign, onSaved });
  const baseId = useId();

  const startErrorId = `${baseId}-start-error`;
  const endErrorId = `${baseId}-end-error`;
  const slotErrorId = `${baseId}-slot-error`;
  const summaryId = `${baseId}-summary`;

  const summary = campaignSlotsSummary(form.values);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    form.submit();
  }

  if (form.confirmation !== null) {
    return (
      <CampaignSlotsConfirmation
        campaign={campaign}
        values={form.values}
        impact={form.confirmation}
        errorMessage={form.submitErrorMessage}
        isSubmitting={form.isSubmitting}
        onConfirm={form.confirm}
        onCancel={form.cancelConfirmation}
      />
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
      {/* El error que no es de ningún campo: permiso, 404 de la campaña, o una caída de red. */}
      {form.formError !== null && <ErrorState message={form.formError.message} />}

      <div className="flex flex-wrap gap-4">
        <label className={`${LABEL_CLASS} min-w-[140px] flex-1`}>
          Hora de apertura
          <Input
            type="time"
            value={form.values.operating_start}
            onChange={(event) => form.setField("operating_start", event.target.value)}
            disabled={form.isSubmitting}
            aria-invalid={form.errors.operating_start !== undefined}
            aria-describedby={
              form.errors.operating_start === undefined ? undefined : startErrorId
            }
          />
          {form.errors.operating_start !== undefined && (
            <span id={startErrorId} className={FIELD_ERROR_CLASS}>
              {form.errors.operating_start}
            </span>
          )}
        </label>

        <label className={`${LABEL_CLASS} min-w-[140px] flex-1`}>
          Hora de cierre
          <Input
            type="time"
            value={form.values.operating_end}
            onChange={(event) => form.setField("operating_end", event.target.value)}
            disabled={form.isSubmitting}
            aria-invalid={form.errors.operating_end !== undefined}
            aria-describedby={form.errors.operating_end === undefined ? undefined : endErrorId}
          />
          {form.errors.operating_end !== undefined && (
            <span id={endErrorId} className={FIELD_ERROR_CLASS}>
              {form.errors.operating_end}
            </span>
          )}
        </label>

        <label className={`${LABEL_CLASS} min-w-[140px] flex-1`}>
          Intervalo de franja
          <Select
            value={String(form.values.slot_minutes)}
            onChange={(event) => form.setField("slot_minutes", Number(event.target.value))}
            disabled={form.isSubmitting}
            aria-invalid={form.errors.slot_minutes !== undefined}
            aria-describedby={form.errors.slot_minutes === undefined ? undefined : slotErrorId}
          >
            {/* El valor guardado puede no estar entre los tres que se ofrecen: el contrato acepta
                cualquier entero positivo y C-10 sigue abierta. Se agrega como opción para no
                cambiar en silencio una configuración que nadie pidió tocar. */}
            {!SLOT_MINUTES_OPTIONS.includes(campaign.slot_minutes) && (
              <option value={String(campaign.slot_minutes)}>
                {campaign.slot_minutes} minutos (configuración actual)
              </option>
            )}
            {SLOT_MINUTES_OPTIONS.map((minutes) => (
              <option key={minutes} value={String(minutes)}>
                {minutes} minutos
              </option>
            ))}
          </Select>
          {form.errors.slot_minutes !== undefined && (
            <span id={slotErrorId} className={FIELD_ERROR_CLASS}>
              {form.errors.slot_minutes}
            </span>
          )}
        </label>
      </div>

      {/* Cuántas columnas dejan los valores que hay puestos, recalculado en cada cambio: es la
          consecuencia de elegir un intervalo y se lee mientras se elige, no al apretar Guardar.
          `aria-live` porque el texto cambia sin que se mueva el foco. */}
      <p id={summaryId} className={HINT_CLASS} aria-live="polite">
        {summary === null
          ? "Indicá una apertura anterior al cierre para ver cuántas franjas quedan."
          : `La grilla queda con ${summary.slots} ${summary.slots === 1 ? "franja" : "franjas"} de ${form.values.slot_minutes} minutos.${
              summary.leftoverMinutes > 0
                ? ` Los últimos ${summary.leftoverMinutes} minutos no completan una franja y quedan fuera.`
                : ""
            }`}
      </p>

      <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[var(--divider)] pt-4">
        <span className={HINT_CLASS}>
          Lo habitual es {DEFAULT_CAMPAIGN_SLOTS.operating_start}–
          {DEFAULT_CAMPAIGN_SLOTS.operating_end} cada {DEFAULT_CAMPAIGN_SLOTS.slot_minutes} minutos.
        </span>
        {/* Sin cambios queda deshabilitado: un `PUT` que no cambia nada es una escritura y una
            entrada de auditoría de más. */}
        <div className="flex gap-2">
          <Button type="button" variant="secondary" onClick={onCancel}>
            Cancelar
          </Button>
          <Button type="submit" disabled={form.isSubmitting || !form.hasChanges}>
            Revisar cambios
          </Button>
        </div>
      </div>
    </form>
  );
}
