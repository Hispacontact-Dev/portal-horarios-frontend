"use client";

import { useId, type FormEvent } from "react";

import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/ErrorState";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";

import { useAgentForm } from "../../hooks/useAgentForm";
import { useCampaignActivities } from "../../hooks/useCampaignActivities";
import type { Activity } from "../../types/activity";
import type { Agent } from "../../types/agent";
import type { Campaign } from "../../types/campaign";
import { MAX_WEEKLY_HOURS, MIN_WEEKLY_HOURS } from "../../utils/agentForm";
import { AgentActivitiesField } from "./AgentActivitiesField";
import { AgentEditConfirmation } from "./AgentEditConfirmation";

/**
 * El alta (T-015) y la edición (T-016) de un agente, en el mismo formulario.
 *
 * **Al dar de alta la campaña entra fija; al editar se puede cambiar.** La lista se consulta por
 * campaña, así que un alta en otra campaña se crearía bien y no aparecería en la tabla de atrás. La
 * edición sí ofrece el selector, porque mover a alguien de campaña es justamente lo que el desglose
 * de T-016 pide, y el aviso explica qué arrastra.
 *
 * **El estado no es un campo.** Ni `agentCreateSchema` ni el `PUT` del formulario lo mandan: un
 * agente nace activo y activar o inactivar es T-017, con su propia confirmación.
 *
 * El catálogo de actividades lo pide este componente y no lo recibe, porque depende de la campaña
 * **elegida**: al moverse de campaña hay que ofrecer las de la campaña nueva. El costo es una
 * lectura repetida del catálogo al abrir el formulario sobre la campaña que la lista ya tenía
 * cargada; la caché del módulo hace que se pinte al instante igual.
 */
interface AgentFormProps {
  /** La campaña de contexto: donde se da de alta, y la del agente que se edita. */
  campaignId: string;
  campaignName: string;
  /** Las campañas habilitadas, para poder mover de campaña al editar. */
  campaigns: readonly Campaign[];
  /** El catálogo de la campaña de contexto, para nombrar lo que la edición le quita al agente. */
  originalActivities: readonly Activity[];
  /** El agente que se edita, o `undefined` para dar de alta. */
  agent?: Agent;
  onSaved: (agent: Agent) => void;
  onCancel: () => void;
}

const LABEL_CLASS = "flex flex-col gap-1.5 text-[13px] text-[var(--text)]";
const HINT_CLASS = "text-[12px] text-[var(--neutral-700)]";
const FIELD_ERROR_CLASS = "text-xs text-[var(--accent-800)]";

export function AgentForm({
  campaignId,
  campaignName,
  campaigns,
  originalActivities,
  agent,
  onSaved,
  onCancel,
}: AgentFormProps) {
  const form = useAgentForm({ campaignId, agent, onSaved });
  const catalog = useCampaignActivities(form.values.campaign_id);
  const baseId = useId();

  const titleId = `${baseId}-title`;
  const nameErrorId = `${baseId}-name-error`;
  const campaignErrorId = `${baseId}-campaign-error`;
  const activitiesErrorId = `${baseId}-activities-error`;
  const hoursErrorId = `${baseId}-hours-error`;
  const userErrorId = `${baseId}-user-error`;

  const isEdit = form.mode === "edit";
  const title = isEdit ? "Editar agente" : "Nuevo agente";
  const selectedCampaignName =
    campaigns.find((it) => it.id === form.values.campaign_id)?.name ?? campaignName;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    form.submit();
  }

  function submitLabel(): string {
    if (form.isCheckingImpact) return "Revisando…";
    if (form.isSubmitting) return isEdit ? "Guardando…" : "Creando…";
    return isEdit ? "Guardar cambios" : "Crear agente";
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="panel max-h-[85vh] w-[min(92vw,520px)] overflow-y-auto bg-[var(--bg)] px-[22px] py-5"
    >
      <h2 id={titleId} className="font-heading text-[22px] font-semibold uppercase leading-none">
        {title}
      </h2>

      {form.confirmation === null ? (
        <>
          {/* Sin prometer el cambio de estado, que es T-017 y todavía no existe. */}
          {!isEdit && (
            <p className={`mt-1.5 ${HINT_CLASS}`}>Se da de alta en {campaignName} y queda activo.</p>
          )}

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

            {isEdit && (
              <label className={LABEL_CLASS}>
                Campaña
                <Select
                  value={form.values.campaign_id}
                  onChange={(event) => form.setCampaign(event.target.value)}
                  disabled={form.isSubmitting}
                  aria-invalid={form.errors.campaign_id !== undefined}
                  aria-describedby={
                    form.errors.campaign_id === undefined ? undefined : campaignErrorId
                  }
                >
                  {campaigns.map((campaign) => (
                    <option key={campaign.id} value={campaign.id}>
                      {campaign.name}
                    </option>
                  ))}
                </Select>
                <span className={HINT_CLASS}>
                  Cambiarla vacía las actividades: hay que elegirlas del catálogo de la campaña
                  nueva.
                </span>
                {form.errors.campaign_id !== undefined && (
                  <span id={campaignErrorId} role="alert" className={FIELD_ERROR_CLASS}>
                    {form.errors.campaign_id}
                  </span>
                )}
              </label>
            )}

            <AgentActivitiesField
              activities={catalog.activities}
              isLoading={catalog.isLoading}
              loadError={catalog.error === null ? null : catalog.error.message}
              onReload={catalog.reload}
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
                Es por donde el agente entra a ver su horario. Si todavía no tiene cuenta, se deja
                vacío.
              </span>
              {form.errors.user_id !== undefined && (
                <span id={userErrorId} role="alert" className={FIELD_ERROR_CLASS}>
                  {form.errors.user_id}
                </span>
              )}
            </label>

            {/* En el alta la campaña no tiene control, pero su error del servidor —campaña
                deshabilitada entre que se abrió el formulario y se guardó— tiene que decirse. */}
            {!isEdit && form.errors.campaign_id !== undefined && (
              <span role="alert" className={FIELD_ERROR_CLASS}>
                {form.errors.campaign_id}
              </span>
            )}

            <div className="flex items-center justify-end gap-2.5 border-t border-[var(--divider)] pt-4">
              <Button
                type="button"
                variant="secondary"
                onClick={onCancel}
                disabled={form.isSubmitting}
              >
                Cancelar
              </Button>
              {/* Al editar, sin cambios no hay nada que guardar: el botón lo dice apagado en vez de
                  mandar un `PUT` vacío. */}
              <Button
                type="submit"
                disabled={form.isSubmitting || form.isCheckingImpact || !form.hasChanges}
              >
                {submitLabel()}
              </Button>
            </div>
          </form>
        </>
      ) : (
        <div className="mt-4">
          <AgentEditConfirmation
            confirmation={form.confirmation}
            nextCampaignName={selectedCampaignName}
            originalActivities={originalActivities}
            isSubmitting={form.isSubmitting}
            onConfirm={form.confirm}
            onCancel={form.cancelConfirmation}
          />
        </div>
      )}
    </div>
  );
}
