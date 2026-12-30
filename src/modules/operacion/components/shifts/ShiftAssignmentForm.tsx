"use client";

import { useId, type FormEvent } from "react";

import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/ErrorState";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { SuccessState } from "@/components/ui/SuccessState";
import { Switch } from "@/components/ui/Switch";
import { WEEKDAY_LABELS, WEEKDAY_ORDER } from "@/lib/utils/constants";

import { useAgentRestDays } from "../../hooks/useAgentRestDays";
import { useShiftAssignmentForm } from "../../hooks/useShiftAssignmentForm";
import { useShiftTemplates } from "../../hooks/useShiftTemplates";
import { useWeekNavigation } from "../../hooks/useWeekNavigation";
import type { Agent } from "../../types/agent";
import {
  assignmentRestDaysWarning,
  formatHours,
  formatWeekdayList,
  type ShiftAssignmentOutcome,
} from "../../utils/shiftAssignmentForm";
import {
  hasWeekday,
  MAX_SHIFT_TEMPLATE_NAME_LENGTH,
  type OperatingRange,
} from "../../utils/shiftTemplateForm";
import {
  formatShiftDuration,
  shiftTemplateDurationMinutes,
  sortShiftTemplatesByName,
} from "../../utils/shiftTemplatesFilters";
import { WeekSelector } from "../shared/WeekSelector";

/**
 * Asignarle un turno a un agente, una semana por vez (T-036).
 *
 * **El agente es fijo**: el panel se abre desde su fila del maestro, así que no tiene selector de
 * agente. Elegir a varios es la asignación masiva (T-037) y tiene su propio control
 * (`AgentMultiSelect`).
 *
 * **La biblioteca es de dónde se copian las horas, no un campo que viaje.** El turno asignado se
 * guarda por agente y día, sin referencia a la plantilla, así que elegir "Mañana" y tipear
 * "08:00–17:00" terminan en el mismo cuerpo. Por eso la jornada sigue editable después de elegir un
 * turno, y editarla suelta la plantilla en vez de contradecirla.
 *
 * **No cierra al recibir el 200.** El lote no es todo o nada: muestra qué quedó asignado y qué día
 * se saltó con su motivo, y desde ahí se carga otra jornada sin perder el agente ni la semana —que
 * es como se le arma a alguien una semana con turnos distintos por día.
 */
interface ShiftAssignmentFormProps {
  agent: Agent;
  /** El nombre de la campaña del agente, para nombrarla en la cabecera. */
  campaignName: string;
  /** El horario operativo de esa campaña, o `null` si no hay ninguno resuelto. */
  operatingRange: OperatingRange | null;
  /** Se llama cuando el lote dejó el turno asignado en al menos un día. */
  onAssigned: () => void;
  onClose: () => void;
}

const LABEL_CLASS = "flex flex-col gap-1.5 text-[13px] text-[var(--text)]";
const HINT_CLASS = "text-[12px] text-[var(--neutral-700)]";
const FIELD_ERROR_CLASS = "text-xs text-[var(--accent-800)]";
const NOTICE_CLASS =
  "rounded border border-[var(--divider)] bg-[var(--accent-100)] px-3 py-2 text-[12px] text-[var(--text)]";

// El mismo rango que el resto de las pantallas de semana del módulo (`MiHorarioView`): el backend no
// publica límites de navegación y C-17 sigue abierta, así que el tope lo fija el cliente.
const WEEK_RANGE = 8;

// El valor del selector que no es ninguna plantilla: la jornada se tipea a mano.
const CUSTOM_TEMPLATE_VALUE = "";

interface AssignmentOutcomeProps {
  outcome: ShiftAssignmentOutcome;
  agentName: string;
  /** El rango de la semana que recibió la asignación, ya escrito. */
  weekLabel: string;
  /** La jornada que viajó, para decir qué fue lo que se asignó. */
  shiftLabel: string;
  /** Los días que se pidieron, escritos: "lunes, martes y viernes". */
  weekdaysLabel: string;
  /** La jornada no salió de la biblioteca: es un turno personalizado (T-033). */
  isCustom: boolean;
  /** El nombre de la plantilla que este envío creó, o `null` si no creó ninguna. */
  createdTemplateName: string | null;
}

/**
 * Lo que contestó el lote.
 *
 * Separa los dos saltados que el contrato distingue con `skipped_date` (Anexo A §4), porque para
 * quien mira no son lo mismo: el que voltea al agente entero manda a arreglar el maestro, y el de un
 * día suelto no deja nada que arreglar —el agente descansa ese día y la semana entró igual.
 */
function AssignmentOutcome({
  outcome,
  agentName,
  weekLabel,
  shiftLabel,
  weekdaysLabel,
  isCustom,
  createdTemplateName,
}: AssignmentOutcomeProps) {
  return (
    <div className="flex flex-col gap-3">
      {/* La marca del turno personalizado. Va **acá y no en la grilla**, y no es la ubicación
          preferida: `ShiftWindowOut` del backend devuelve solo `start` y `end`, así que ni
          `GET /programacion` ni `GET /mi-horario` dicen de qué plantilla salió una jornada ya
          guardada. Lo único que este panel sabe con certeza es lo que él mismo acaba de mandar, y
          eso es lo que marca. El pedido para marcarlo en la grilla está en
          `backlog/BACKEND-T033-MARCA-PERSONALIZADO.md`. */}
      {outcome.assigned ? (
        <SuccessState
          message={`Turno de ${shiftLabel} asignado a ${agentName}: ${weekdaysLabel}. Semana ${weekLabel}.`}
        />
      ) : (
        // No es un error del envío: el servidor contestó 200 y no escribió ningún día. Por eso se
        // dice con el mismo tono que el resto del resultado y no con `ErrorState`.
        <p role="status" className={NOTICE_CLASS}>
          No se asignó ningún día de la semana {weekLabel}. {agentName} sigue sin turno esa semana.
        </p>
      )}

      {/* La plantilla se dice **aunque no se haya asignado nada**: quedó creada en la biblioteca, y
          callarlo mandaría a crearla de nuevo contra su propio 409. */}
      {createdTemplateName !== null && (
        <p className={HINT_CLASS}>
          La jornada se guardó en la biblioteca como <strong>{createdTemplateName}</strong>: otros
          agentes ya la pueden usar.
        </p>
      )}

      {createdTemplateName === null && isCustom && outcome.assigned && (
        <div className="flex flex-wrap items-center gap-2">
          <Badge className="border border-[var(--accent)] text-[var(--accent-700)]">
            Turno personalizado
          </Badge>
          <span className={HINT_CLASS}>
            No entró a la biblioteca: es solo de este agente y esta semana.
          </span>
        </div>
      )}

      {outcome.agentReasons.length > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className="text-[13px] font-medium">Por qué quedó afuera</h3>
          <ul className={`flex list-disc flex-col gap-0.5 pl-5 ${HINT_CLASS}`}>
            {outcome.agentReasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </div>
      )}

      {outcome.skippedDays.length > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className="text-[13px] font-medium">
            {outcome.skippedDays.length === 1 ? "Un día quedó afuera" : "Días que quedaron afuera"}
          </h3>
          <ul className={`flex list-disc flex-col gap-0.5 pl-5 ${HINT_CLASS}`}>
            {outcome.skippedDays.map((day) => (
              <li key={day.dayLabel}>
                {day.dayLabel}: {day.reason}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function ShiftAssignmentForm({
  agent,
  campaignName,
  operatingRange,
  onAssigned,
  onClose,
}: ShiftAssignmentFormProps) {
  const library = useShiftTemplates();
  const week = useWeekNavigation({ range: WEEK_RANGE });
  const form = useShiftAssignmentForm({
    agent,
    templates: library.templates,
    operatingRange,
    onAssigned,
    // La plantilla recién creada pasa a estar elegida en el selector, así que la biblioteca cargada
    // quedó vieja: sin esto sería un id que no está entre las opciones.
    onTemplateCreated: library.reload,
  });
  // Los descansos de esa semana, para avisar antes de mandar que un día marcado no se va a asignar
  // (T-040). Se leen acá y no dentro de `useShiftAssignmentForm` porque la semana es de este panel:
  // el hook recibe la jornada y recién sabe el lunes al enviarlo.
  const rests = useAgentRestDays(agent.campaign_id, week.weekStart, agent.id);
  // Mientras la lectura viaja no se afirma nada: el aviso aparece recién con los descansos en mano.
  const restWarning = rests.isLoading
    ? null
    : assignmentRestDaysWarning(form.values, rests.dates);
  const baseId = useId();

  const titleId = `${baseId}-title`;
  const startErrorId = `${baseId}-start-error`;
  const endErrorId = `${baseId}-end-error`;
  const weekdaysErrorId = `${baseId}-weekdays-error`;
  const libraryHintId = `${baseId}-library-hint`;
  const templateNameErrorId = `${baseId}-template-name-error`;

  // Solo los turnos en circulación: una plantilla deshabilitada dejó de ofrecerse justo para esto
  // (T-031). Las horas de una semana vieja no se reconstruyen desde acá, así que no hace falta
  // ofrecerla para leerla.
  const options = sortShiftTemplatesByName(library.templates.filter((it) => it.is_enabled));

  // Lo que le pasa a la biblioteca, dicho en una línea. El error no entra acá: lo cuenta
  // `ErrorState`, que además trae el reintento.
  const libraryHint =
    library.isLoading
      ? "Cargando la biblioteca…"
      : library.error === null && options.length === 0
        ? "No hay turnos activos en la biblioteca: cargá la jornada a mano."
        : null;

  // La misma derivación que pinta la biblioteca, así que la duración que se ve antes de asignar es
  // la que se ve en la fila del turno. `null` con la jornada incompleta o invertida.
  const durationMinutes = shiftTemplateDurationMinutes(form.values);

  // La semana se resuelve después de montar (`useWeekNavigation`), así que hay un render sin lunes.
  const canSubmit = !form.isSubmitting && week.weekStart !== null;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (week.weekStart === null) return;
    form.submit(week.weekStart);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="panel max-h-[85vh] w-[min(92vw,560px)] overflow-y-auto bg-[var(--bg)] px-[22px] py-5"
    >
      <h2 id={titleId} className="font-heading text-[22px] font-semibold uppercase leading-none">
        Asignar turno
      </h2>

      <p className={`mt-1.5 ${HINT_CLASS}`}>
        {agent.full_name} · {campaignName} · {formatHours(agent.weekly_contracted_hours)}{" "}
        contratadas
      </p>

      {form.outcome !== null && form.submitted !== null ? (
        <div className="mt-4 flex flex-col gap-4">
          <AssignmentOutcome
            outcome={form.outcome}
            agentName={agent.full_name}
            weekLabel={week.label}
            shiftLabel={`${form.submitted.start}–${form.submitted.end}`}
            weekdaysLabel={formatWeekdayList(form.submitted.weekdays)}
            isCustom={form.submitted.templateId === CUSTOM_TEMPLATE_VALUE}
            createdTemplateName={form.createdTemplate?.name ?? null}
          />

          <div className="flex items-center justify-end gap-2.5 border-t border-[var(--divider)] pt-4">
            {/* Cargar otra jornada sin cerrar: es como se le arma a alguien una semana con turnos
                distintos por día, que son varios envíos porque el cuerpo lleva una sola jornada. */}
            <Button type="button" variant="secondary" onClick={form.reset}>
              Asignar otro turno
            </Button>
            <Button type="button" onClick={onClose}>
              Cerrar
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-4" noValidate>
          {/* El error del envío entero: permiso, red, o un rango de fechas que el servidor rechazó. */}
          {form.formError !== null && <ErrorState message={form.formError.message} />}

          <div className={`${LABEL_CLASS} border-b border-[var(--divider)] pb-4`}>
            Semana
            <WeekSelector navigation={week} />
            <span className={HINT_CLASS}>
              El turno se asigna de lunes a domingo de esta semana, solo en los días marcados.
            </span>
          </div>

          {/* El estado de la biblioteca va **fuera** del `label`: `ErrorState` trae su botón de
              reintento, y adentro pasaría a formar parte del nombre accesible del selector y un clic
              en él enfocaría el selector en vez de reintentar. Queda enganchado por
              `aria-describedby`, que es lo que lo asocia sin meterlo en el nombre. */}
          <div className="flex flex-col gap-1.5">
            <label className={LABEL_CLASS}>
              Turno de la biblioteca
              <Select
                value={form.values.templateId}
                onChange={(event) => form.selectTemplate(event.target.value)}
                disabled={form.isSubmitting || library.isLoading}
                aria-describedby={libraryHint === null ? undefined : libraryHintId}
              >
                <option value={CUSTOM_TEMPLATE_VALUE}>Jornada a medida</option>
                {options.map((template) => (
                  <option key={template.id} value={template.id}>
                    {template.name} ({template.start}–{template.end})
                  </option>
                ))}
              </Select>
            </label>

            {/* La biblioteca no hace falta para asignar: elegir un turno copia sus horas, y sin
                biblioteca las horas se tipean. Por eso lo que falla o está vacío se dice y no
                bloquea el panel. `role="status"` porque los dos aparecen después del primer render,
                cuando la lectura contesta. */}
            {libraryHint !== null && (
              <span id={libraryHintId} role="status" className={HINT_CLASS}>
                {libraryHint}
              </span>
            )}
            {library.error !== null && (
              <ErrorState message={library.error.message} onRetry={library.reload} />
            )}
          </div>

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

            {/* La duración no se guarda: se deriva. Va como texto porque no hay nada que elegir, y se
                anuncia con `aria-live` para que el cambio al tipear la hora llegue a un lector de
                pantalla sin tener que ir a buscarlo. */}
            <div className={`${LABEL_CLASS} min-w-[120px] flex-1`}>
              Duración
              <output aria-live="polite" className="text-[13px] font-medium leading-[38px]">
                {durationMinutes === null ? "—" : formatShiftDuration(durationMinutes)}
              </output>
            </div>
          </div>

          <fieldset className="border-t border-[var(--divider)] pt-4">
            <legend className="mb-2 text-[13px] text-[var(--text)]">Días de programación</legend>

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

          {/* Solo con jornada a medida: una que ya salió de una plantilla no se vuelve a guardar, y
              la casilla ahí ofrecería duplicar lo que ya está en la biblioteca. Es lo que convierte
              un turno personalizado en uno reutilizable sin salir del panel. */}
          {form.values.templateId === CUSTOM_TEMPLATE_VALUE && (
            <div className="flex flex-col gap-1.5 border-t border-[var(--divider)] pt-4">
              <div className="flex items-center gap-2.5">
                <Switch
                  checked={form.values.saveAsTemplate}
                  label="Guardar esta jornada en la biblioteca"
                  onChange={() => form.setField("saveAsTemplate", !form.values.saveAsTemplate)}
                  disabled={form.isSubmitting}
                />
                <span className="text-[13px] text-[var(--text)]">
                  Guardar esta jornada en la biblioteca
                </span>
              </div>

              <span className={HINT_CLASS}>
                {form.values.saveAsTemplate
                  ? "Se crea el turno y después se asigna, así queda disponible para otros agentes."
                  : "Sin esto, la jornada es solo de este agente y esta semana: no entra a la biblioteca."}
              </span>

              {/* El nombre se monta recién con la casilla marcada: un campo deshabilitado al lado de
                  un interruptor apagado es ruido, y el único que lo necesita es quien va a guardar. */}
              {form.values.saveAsTemplate && (
                <label className={`${LABEL_CLASS} mt-1.5`}>
                  Nombre del turno
                  <Input
                    value={form.values.templateName}
                    onChange={(event) => form.setField("templateName", event.target.value)}
                    disabled={form.isSubmitting}
                    maxLength={MAX_SHIFT_TEMPLATE_NAME_LENGTH}
                    aria-invalid={form.errors.templateName !== undefined}
                    aria-describedby={
                      form.errors.templateName === undefined ? undefined : templateNameErrorId
                    }
                    placeholder="Mañana, Tarde, Fin de semana…"
                  />
                  {form.errors.templateName !== undefined && (
                    <span id={templateNameErrorId} className={FIELD_ERROR_CLASS}>
                      {form.errors.templateName}
                    </span>
                  )}
                </label>
              )}
            </div>
          )}

          {/* Las horas de la semana contra el contrato, que es el dato con el que se decide si la
              jornada alcanza. Derivado y no editable, igual que la duración. */}
          <div className={`${LABEL_CLASS} border-t border-[var(--divider)] pt-4`}>
            Horas de la semana
            <output aria-live="polite" className="text-[13px] font-medium">
              {form.weeklyHours === null
                ? "—"
                : `${formatHours(form.weeklyHours)} de ${formatHours(agent.weekly_contracted_hours)} contratadas`}
            </output>
          </div>

          {/* Los dos avisos informan y no bloquean, así que son `role="status"` y no `role="alert"`:
              las horas contratadas son el contrato del agente y no un tope que el backend valide, y
              la jornada fuera de la operación la acepta igual. */}
          {form.hoursNotice !== null && (
            <p role="status" className={NOTICE_CLASS}>
              {form.hoursNotice}
            </p>
          )}

          {form.warning !== null && (
            <p role="status" className={NOTICE_CLASS}>
              {form.warning}
            </p>
          )}

          {/* El solape con el descanso, dicho antes del envío (T-040). También informa y no bloquea:
              el descanso le gana al turno y el resto de la semana se asigna igual. */}
          {restWarning !== null && (
            <p role="status" className={NOTICE_CLASS}>
              {restWarning}
            </p>
          )}

          {/* Lo que no se pudo mirar no se calla: sin los descansos leídos, que no salga el aviso no
              quiere decir que no haya ningún día de descanso entre los marcados. */}
          {rests.error !== null && (
            <p role="status" className={NOTICE_CLASS}>
              No se pudieron leer los descansos de la semana, así que no se puede avisar si alguno de
              los días marcados es de descanso. {rests.error.message}
            </p>
          )}

          {/* Dicho antes de asignar porque después no se deshace: el backend guarda por agente y día
              (`upsert`), así que la jornada nueva reemplaza a la que hubiera en esos días sin
              preguntar. No se puede mostrar cuál era: el panel no lee la programación de la semana,
              y leerla es la matriz semanal (T-038). */}
          <p className={HINT_CLASS}>
            Reasignar reemplaza el turno que el agente tuviera en los días marcados de esa semana.
          </p>

          <div className="flex items-center justify-end gap-2.5 border-t border-[var(--divider)] pt-4">
            <Button
              type="button"
              variant="secondary"
              onClick={onClose}
              disabled={form.isSubmitting}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={!canSubmit}>
              {form.isSubmitting ? "Asignando…" : "Asignar turno"}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
