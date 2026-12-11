"use client";

import { useId, type FormEvent } from "react";

import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/ErrorState";
import { Input } from "@/components/ui/Input";

import { useAgentForm } from "../../hooks/useAgentForm";
import type { Activity } from "../../types/activity";
import type { Agent } from "../../types/agent";
import { MAX_WEEKLY_HOURS, MIN_WEEKLY_HOURS } from "../../utils/agentForm";
import { AgentActivitiesField } from "./AgentActivitiesField";

/**
 * El alta de un agente en la campaña que se está consultando (T-015).
 *
 * **La campaña entra fija, no como selector.** La lista se consulta por campaña, así que un alta en
 * otra campaña se crearía bien y no aparecería en la tabla de atrás: el criterio de la tarea es que
 * el agente aparezca en la lista, y la única forma de garantizarlo es dar de alta donde se está
 * mirando. Para otra campaña se cambia el filtro.
 *
 * **El estado tampoco es un campo.** Ni `agentCreateSchema` ni el backend lo aceptan en el alta: un
 * agente nace activo y se inactiva después (T-017). Se informa en vez de ofrecer un control que no
 * tendría a dónde enviar su valor.
 */
interface AgentFormProps {
  campaignId: string;
  /** Para nombrar la campaña en la que se está dando de alta. */
  campaignName: string;
  /** El catálogo de la campaña, para elegir las actividades habilitadas. */
  activities: readonly Activity[];
  activitiesLoading: boolean;
  activitiesError: string | null;
  onReloadActivities: () => void;
  onCreated: (agent: Agent) => void;
  onCancel: () => void;
}

const LABEL_CLASS = "flex flex-col gap-1.5 text-[13px] text-[var(--text)]";
const HINT_CLASS = "text-[12px] text-[var(--neutral-700)]";
const FIELD_ERROR_CLASS = "text-xs text-[var(--accent-800)]";

export function AgentForm({
  campaignId,
  campaignName,
  activities,
  activitiesLoading,
  activitiesError,
  onReloadActivities,
  onCreated,
  onCancel,
}: AgentFormProps) {
  const form = useAgentForm({ campaignId, onCreated });
  const baseId = useId();

  const titleId = `${baseId}-title`;
  const nameErrorId = `${baseId}-name-error`;
  const activitiesErrorId = `${baseId}-activities-error`;
  const hoursErrorId = `${baseId}-hours-error`;
  const userErrorId = `${baseId}-user-error`;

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
        Nuevo agente
      </h2>
      {/* Sin prometer la edición ni el cambio de estado: son T-016 y T-017, y hoy la lista solo
          abre el detalle. */}
      <p className={`mt-1.5 ${HINT_CLASS}`}>Se da de alta en {campaignName} y queda activo.</p>

      <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-4" noValidate>
        {/* El error que no es de ningún campo: permiso, red, o una respuesta fuera de contrato. */}
        {form.formError !== null && <ErrorState message={form.formError.message} />}

        <label className={LABEL_CLASS}>
          Nombre
          <Input
            value={form.values.full_name}
            onChange={(event) => form.setField("full_name", event.target.value)}
            disabled={form.isSubmitting}
            aria-invalid={form.errors.full_name !== undefined}
            aria-describedby={form.errors.full_name === undefined ? undefined : nameErrorId}
            placeholder="Nombre y apellido"
          />
          {form.errors.full_name !== undefined && (
            <span id={nameErrorId} role="alert" className={FIELD_ERROR_CLASS}>
              {form.errors.full_name}
            </span>
          )}
        </label>

        <AgentActivitiesField
          activities={activities}
          isLoading={activitiesLoading}
          loadError={activitiesError}
          onReload={onReloadActivities}
          selected={form.values.allowed_activity_ids}
          onToggle={form.toggleActivity}
          error={form.errors.allowed_activity_ids}
          errorId={activitiesErrorId}
          disabled={form.isSubmitting}
        />

        <label className={LABEL_CLASS}>
          Horas semanales contratadas
          {/* `text` con teclado decimal y no `number`: el `number` del navegador rechaza la coma
              —que en español es el separador decimal— y cambia el valor con la rueda del mouse. */}
          <Input
            type="text"
            inputMode="decimal"
            value={form.values.weekly_contracted_hours}
            onChange={(event) => form.setField("weekly_contracted_hours", event.target.value)}
            disabled={form.isSubmitting}
            aria-invalid={form.errors.weekly_contracted_hours !== undefined}
            aria-describedby={
              form.errors.weekly_contracted_hours === undefined ? undefined : hoursErrorId
            }
            placeholder={`Entre ${MIN_WEEKLY_HOURS} y ${MAX_WEEKLY_HOURS}`}
            className="max-w-[160px]"
          />
          {form.errors.weekly_contracted_hours !== undefined && (
            <span id={hoursErrorId} role="alert" className={FIELD_ERROR_CLASS}>
              {form.errors.weekly_contracted_hours}
            </span>
          )}
        </label>

        <label className={LABEL_CLASS}>
          Usuario del portal (opcional)
          <Input
            value={form.values.user_id}
            onChange={(event) => form.setField("user_id", event.target.value)}
            disabled={form.isSubmitting}
            aria-invalid={form.errors.user_id !== undefined}
            aria-describedby={form.errors.user_id === undefined ? undefined : userErrorId}
            placeholder="Identificador del usuario"
          />
          <span className={HINT_CLASS}>
            Es por donde el agente entra a ver su horario. Si todavía no tiene cuenta, se deja vacío.
          </span>
          {form.errors.user_id !== undefined && (
            <span id={userErrorId} role="alert" className={FIELD_ERROR_CLASS}>
              {form.errors.user_id}
            </span>
          )}
        </label>

        {/* La campaña no tiene control propio, pero su error del servidor —campaña deshabilitada
            entre que se abrió el formulario y se guardó— tiene que decirse en alguna parte. */}
        {form.errors.campaign_id !== undefined && (
          <span role="alert" className={FIELD_ERROR_CLASS}>
            {form.errors.campaign_id}
          </span>
        )}

        <div className="flex items-center justify-end gap-2.5 border-t border-[var(--divider)] pt-4">
          <Button type="button" variant="secondary" onClick={onCancel} disabled={form.isSubmitting}>
            Cancelar
          </Button>
          <Button type="submit" disabled={form.isSubmitting}>
            {form.isSubmitting ? "Creando…" : "Crear agente"}
          </Button>
        </div>
      </form>
    </div>
  );
}
