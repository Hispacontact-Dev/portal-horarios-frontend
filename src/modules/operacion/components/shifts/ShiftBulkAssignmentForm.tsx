"use client";

import { useId, useMemo, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { WEEKDAY_LABELS, WEEKDAY_ORDER } from "@/lib/utils/constants";
import { toISODate } from "@/lib/utils/week";

import { useShiftBulkAssignment } from "../../hooks/useShiftBulkAssignment";
import type { Weekday } from "../../types/primitives";
import type { ShiftTemplate } from "../../types/shift";
import { agentsLabel } from "../../utils/format";
import { formatHours } from "../../utils/shiftAssignmentForm";
import {
  MAX_BULK_WEEKS,
  NO_SHIFT_VALUE,
  bulkOperatingRangeWarning,
  bulkWeeklyHours,
  emptyBulkValues,
  patternFromTemplate,
  patternGroups,
  validateBulkAssignment,
  type ShiftBulkAssignmentErrors,
  type ShiftBulkAssignmentField,
  type ShiftBulkAssignmentValues,
} from "../../utils/shiftBulkAssignment";
import type { OperatingRange } from "../../utils/shiftTemplateForm";
import {
  formatShiftDuration,
  shiftTemplateDurationMinutes,
  sortShiftTemplatesByName,
} from "../../utils/shiftTemplatesFilters";
import { AgentMultiSelect } from "../shared/AgentMultiSelect";
import { ShiftBulkAssignmentReview } from "./ShiftBulkAssignmentReview";

/**
 * Asignar turnos a varios agentes de una vez, con patrón (T-037).
 *
 * **Dos etapas, y la segunda no es una formalidad**: el formulario arma el lote y la revisión dice
 * qué semanas se van a escribir, cuáles quedan afuera por estar publicadas y qué es lo que no se
 * puede saber antes de aplicar. Escribir sin ese paso dejaría a quien confirma sin manera de
 * enterarse de que el rango pisaba una semana ya publicada.
 *
 * **El patrón se arma acá y muere acá.** No es una entidad que se guarde: el backend no tiene dónde,
 * y lo que viaja son las llamadas que salen de él (una por jornada y por semana). El "turno único"
 * es el mismo patrón con la misma plantilla repetida.
 *
 * **Solo turnos activos.** Una plantilla deshabilitada "deja de ofrecerse para asignar" (C-11), así
 * que no entra al selector del patrón ni aunque el panel se haya abierto desde su fila.
 */
interface ShiftBulkAssignmentFormProps {
  /** La biblioteca ya cargada: de acá salen los turnos que el patrón puede elegir. */
  templates: readonly ShiftTemplate[];
  /**
   * La campaña que se está mirando, o `null` si no hay ninguna resuelta.
   *
   * Hace falta para dos cosas: acotar los agentes que ofrece el selector y leer el estado de cada
   * semana (`GET /programacion` la exige). Sin campaña el lote no se puede revisar, así que el panel
   * lo dice y no deja confirmar.
   */
  campaignId: string | null;
  /**
   * El horario operativo de esa campaña, o `null` si no hay ninguna resuelta.
   *
   * Solo alimenta el aviso de los turnos que se salen de la operación (T-040): no bloquea el lote,
   * porque el backend guarda la jornada igual.
   */
  operatingRange: OperatingRange | null;
  /** La plantilla desde cuya fila se abrió, para precargar el patrón. */
  source?: ShiftTemplate;
  /** Se llama cuando el lote dejó al menos un agente asignado. No cierra el panel. */
  onAssigned: () => void;
  onClose: () => void;
}

const LABEL_CLASS = "flex flex-col gap-1.5 text-[13px] text-[var(--text)]";
const HINT_CLASS = "text-[12px] text-[var(--neutral-700)]";
const FIELD_ERROR_CLASS = "text-xs text-[var(--accent-800)]";
const NOTICE_CLASS =
  "border border-[var(--divider)] bg-[var(--accent-100)] px-3 py-2 text-[12px] text-[var(--text)]";

/** Cómo se lee un turno en el selector del patrón: "Mañana · 07:00–15:00 · 8 h". */
function templateOptionLabel(template: ShiftTemplate): string {
  const minutes = shiftTemplateDurationMinutes(template);
  const duration = minutes === null ? "" : ` · ${formatShiftDuration(minutes)}`;
  return `${template.name} · ${template.start}–${template.end}${duration}`;
}

export function ShiftBulkAssignmentForm({
  templates,
  campaignId,
  operatingRange,
  source,
  onAssigned,
  onClose,
}: ShiftBulkAssignmentFormProps) {
  const titleId = useId();
  const agentsLabelId = useId();
  const agentsErrorId = useId();
  const patternErrorId = useId();
  // Del primer render y nada más: el `Modal` no renderiza nada cerrado, así que cada apertura monta
  // el panel de nuevo y vuelve a leer el día de hoy.
  const [today] = useState(() => toISODate(new Date()));
  const [values, setValues] = useState<ShiftBulkAssignmentValues>(() => ({
    ...emptyBulkValues(today),
    ...(source === undefined ? {} : { pattern: patternFromTemplate(source) }),
  }));
  const [errors, setErrors] = useState<ShiftBulkAssignmentErrors>({});
  const [stage, setStage] = useState<"form" | "review">("form");
  // La cadena vacía nunca viaja: sin campaña el panel no deja llegar a la revisión, que es lo único
  // que la usa.
  const bulk = useShiftBulkAssignment(campaignId ?? "");

  // Las que se pueden asignar, ordenadas como la biblioteca. El patrón se resuelve contra esta lista
  // y no contra la biblioteca entera: una plantilla retirada no se ofrece ni se manda.
  const options = useMemo(
    () => sortShiftTemplatesByName(templates.filter((it) => it.is_enabled)),
    [templates],
  );
  const groups = useMemo(() => patternGroups(values.pattern, options), [values.pattern, options]);
  const weeklyHours = bulkWeeklyHours(groups);
  const operatingWarning = bulkOperatingRangeWarning(groups, operatingRange);
  const hasCampaign = campaignId !== null;

  function setField<K extends ShiftBulkAssignmentField>(
    field: K,
    value: ShiftBulkAssignmentValues[K],
  ) {
    setValues((prev) => ({ ...prev, [field]: value }));
    // El mensaje de ese campo se va al tocarlo: dejarlo mientras se corrige convierte la ayuda en
    // ruido.
    setErrors((prev) => {
      if (prev[field] === undefined) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  function setPatternDay(day: Weekday, templateId: string) {
    setValues((prev) => ({ ...prev, pattern: { ...prev.pattern, [day]: templateId } }));
    setErrors((prev) => {
      if (prev.pattern === undefined) return prev;
      const next = { ...prev };
      delete next.pattern;
      return next;
    });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const found = validateBulkAssignment(values, options, today);
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setStage("review");
    void bulk.review(values);
  }

  function handleBack() {
    // Lo revisado dejó de ser lo que se va a mandar: volver al formulario borra la revisión en vez
    // de dejarla para confirmar un alcance que ya no es el que está en pantalla.
    bulk.reset();
    setStage("form");
  }

  async function handleConfirm() {
    const applied = await bulk.assign(values, groups);
    // Recién con algo escrito: el conteo de agentes de la biblioteca cambió y la tabla de atrás
    // tiene que volver a pedirlo. El panel sigue abierto, que es donde está el informe.
    if (applied !== undefined && applied.result.assigned_agent_ids.length > 0) onAssigned();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="panel max-h-[85vh] w-[min(92vw,560px)] overflow-y-auto bg-[var(--bg)] px-[22px] py-5"
    >
      <h2 id={titleId} className="font-heading text-[22px] font-semibold uppercase leading-none">
        {stage === "review"
          ? bulk.applied !== null
            ? "Resultado del lote"
            : "Revisar el lote"
          : "Asignar turnos"}
      </h2>

      {stage === "review" ? (
        <div className="mt-4">
          <ShiftBulkAssignmentReview
            agentCount={values.agentIds.length}
            groups={groups}
            weeklyHours={weeklyHours}
            from={values.from}
            weeks={values.weeks}
            isReviewing={bulk.isReviewing}
            preview={bulk.preview}
            isAssigning={bulk.isAssigning}
            applied={bulk.applied}
            error={bulk.error}
            onRetryReview={() => void bulk.review(values)}
            onRetryAssign={() => void handleConfirm()}
            onBack={handleBack}
            onConfirm={() => void handleConfirm()}
            onClose={onClose}
          />
        </div>
      ) : (
        <>
          <p className={`mt-2 ${HINT_CLASS}`}>
            El mismo turno, o un patrón con un turno distinto por día, para todos los agentes
            elegidos. Lo ya programado de cada día se reemplaza por esta jornada.
          </p>

          {options.length === 0 ? (
            <div className="mt-4 flex flex-col gap-3">
              <EmptyState message="No hay turnos activos en la biblioteca: no hay nada que asignar." />
              <div className="flex justify-end">
                <Button onClick={onClose}>Cerrar</Button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-4" noValidate>
              <div
                role="group"
                aria-labelledby={agentsLabelId}
                className="flex flex-col gap-1.5"
                {...(errors.agentIds === undefined ? {} : { "aria-describedby": agentsErrorId })}
              >
                <span id={agentsLabelId} className="text-[13px] text-[var(--text)]">
                  Agentes
                </span>
                {!hasCampaign && (
                  <p className={NOTICE_CLASS} role="status">
                    Todavía no hay una campaña elegida. El lote la necesita para saber qué semanas
                    están publicadas, así que no se puede asignar hasta que haya una.
                  </p>
                )}
                <AgentMultiSelect
                  campaignId={campaignId}
                  value={values.agentIds}
                  onChange={(agentIds) => setField("agentIds", agentIds)}
                />
                {errors.agentIds !== undefined && (
                  <p id={agentsErrorId} className={FIELD_ERROR_CLASS} role="alert">
                    {errors.agentIds}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className={LABEL_CLASS}>
                  Desde
                  <Input
                    type="date"
                    value={values.from}
                    min={today}
                    onChange={(event) => setField("from", event.target.value)}
                  />
                  <span className={HINT_CLASS}>
                    La primera semana arranca este día: los días anteriores del patrón no se tocan.
                  </span>
                  {errors.from !== undefined && (
                    <span className={FIELD_ERROR_CLASS} role="alert">
                      {errors.from}
                    </span>
                  )}
                </label>

                <label className={LABEL_CLASS}>
                  Cuántas semanas
                  <Select
                    value={String(values.weeks)}
                    onChange={(event) => setField("weeks", Number(event.target.value))}
                  >
                    {Array.from({ length: MAX_BULK_WEEKS }, (_, index) => index + 1).map((count) => (
                      <option key={count} value={count}>
                        {count === 1 ? "1 semana" : `${count} semanas`}
                      </option>
                    ))}
                  </Select>
                  <span className={HINT_CLASS}>
                    Semanas consecutivas desde esa fecha. Las que estén publicadas quedan afuera.
                  </span>
                  {errors.weeks !== undefined && (
                    <span className={FIELD_ERROR_CLASS} role="alert">
                      {errors.weeks}
                    </span>
                  )}
                </label>
              </div>

              <fieldset
                className="flex flex-col gap-2 border border-[var(--divider)] px-3 py-3"
                {...(errors.pattern === undefined ? {} : { "aria-describedby": patternErrorId })}
              >
                <legend className="px-1 text-[13px] font-semibold text-[var(--text)]">
                  Turno de cada día
                </legend>
                <p className={HINT_CLASS}>
                  El mismo turno en varios días es un turno único; turnos distintos son un patrón. Los
                  días en &quot;sin turno&quot; no se tocan.
                </p>

                {WEEKDAY_ORDER.map((day) => (
                  <label key={day} className="flex items-center gap-3 text-[13px]">
                    <span className="w-[80px] shrink-0">{WEEKDAY_LABELS[day]}</span>
                    <Select
                      className="min-w-0 flex-1"
                      value={values.pattern[day]}
                      onChange={(event) => setPatternDay(day, event.target.value)}
                    >
                      <option value={NO_SHIFT_VALUE}>Sin turno</option>
                      {options.map((template) => (
                        <option key={template.id} value={template.id}>
                          {templateOptionLabel(template)}
                        </option>
                      ))}
                    </Select>
                  </label>
                ))}

                {errors.pattern !== undefined && (
                  <p id={patternErrorId} className={FIELD_ERROR_CLASS} role="alert">
                    {errors.pattern}
                  </p>
                )}

                {/* La cuenta que decide si el patrón es el que se quería: las horas que le deja a
                    cada agente, no la suma del lote. */}
                {weeklyHours !== null && weeklyHours > 0 && (
                  <p className={HINT_CLASS}>
                    Un patrón de {formatHours(weeklyHours)} por semana completa a cada agente.
                  </p>
                )}

                {/* Informa y no bloquea, igual que en la asignación individual: el backend no mira
                    la campaña al guardar la jornada. */}
                {operatingWarning !== null && (
                  <p className={NOTICE_CLASS} role="status">
                    {operatingWarning}
                  </p>
                )}
              </fieldset>

              <footer className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <Button type="button" variant="secondary" onClick={onClose}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={!hasCampaign}>
                  Revisar el lote
                </Button>
              </footer>

              <p className={HINT_CLASS}>
                {values.agentIds.length === 0
                  ? "Todavía no hay agentes elegidos."
                  : `${agentsLabel(values.agentIds.length)} en el lote.`}
              </p>
            </form>
          )}
        </>
      )}
    </div>
  );
}
