"use client";

import type { ClassifiedError } from "@/lib/api/errors";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";

import type {
  ShiftPropagationApplied,
  ShiftPropagationPreview,
} from "../../hooks/useShiftTemplatePropagation";
import type { Weekday } from "../../types/primitives";
import { formatOpsDate, formatOpsDayLabel } from "../../utils/format";
import { formatWeekdayList } from "../../utils/shiftAssignmentForm";
import {
  shiftPropagationOutcome,
  type DatePropagation,
} from "../../utils/shiftTemplatePropagation";
import { OpsSkeleton } from "../shared/OpsSkeleton";

/**
 * El paso de confirmación de la propagación controlada (T-035): qué alcanza reprogramar el turno,
 * antes de escribir nada, y qué quedó escrito después.
 *
 * **No pide ni escribe nada**: recibe lo que revisó `useShiftTemplatePropagation` y lo muestra. Las
 * dos operaciones las dispara el formulario, que es quien tiene la plantilla y el alcance.
 *
 * **Cuenta agentes por fecha, no renglones por agente.** Veinte agentes por cinco semanas son cien
 * renglones que no se leen; "el martes 29 reprograma a 12" sí. El detalle agente por agente está en
 * la grilla, que es donde se corrige.
 */
interface ShiftTemplatePropagationPreviewProps {
  templateName: string;
  /** La jornada guardada hasta ahora, para poder comparar. */
  previous: ShiftLabel;
  /** La jornada que se está por guardar. */
  next: ShiftLabel;
  /** Desde qué fecha se reprograma. */
  from: string;
  /** Cuántos agentes se eligieron. */
  agentCount: number;
  isReviewing: boolean;
  preview: ShiftPropagationPreview | null;
  isPropagating: boolean;
  /** Lo que el lote dejó escrito, o `null` si todavía no se confirmó. */
  applied: ShiftPropagationApplied | null;
  /**
   * La plantilla ya quedó guardada, aunque la reprogramación no haya terminado.
   *
   * Cambia lo que esta pantalla puede afirmar: con el turno ya escrito, decir "antes de guardar"
   * sería mentir, repetir el `PUT` no haría falta y cerrar tiene que recargar la biblioteca.
   */
  savedAlready: boolean;
  error: ClassifiedError | null;
  /** Vuelve al formulario sin guardar nada. */
  onBack: () => void;
  /** Guarda la plantilla y manda el lote. */
  onConfirm: () => void;
  /** Cierra con el trabajo ya hecho. */
  onClose: () => void;
}

interface ShiftLabel {
  start: string;
  end: string;
  weekdays: readonly Weekday[];
}

const HINT_CLASS = "text-[12px] text-[var(--neutral-700)]";
const NOTICE_CLASS =
  "rounded border border-[var(--divider)] bg-[var(--accent-100)] px-3 py-2 text-[12px] text-[var(--text)]";
const SECTION_TITLE_CLASS = "text-[13px] font-semibold text-[var(--text)]";

function shiftLabel(shift: ShiftLabel): string {
  return `${shift.start}–${shift.end} · ${formatWeekdayList(shift.weekdays)}`;
}

function agentsLabel(count: number): string {
  return count === 1 ? "1 agente" : `${count} agentes`;
}

/** El verbo que concuerda con el conteo: con un agente el sujeto es singular. */
function agree(count: number, singular: string, plural: string): string {
  return count === 1 ? singular : plural;
}

/** Lo que le pasa a una fecha, escrito con los tres conteos que de verdad tienen algo. */
function datePropagationLabel(date: DatePropagation): string {
  const parts: string[] = [];
  if (date.reassigned > 0) {
    parts.push(
      `${agentsLabel(date.reassigned)} ${agree(date.reassigned, "pasa", "pasan")} a la jornada nueva`,
    );
  }
  if (date.added > 0) {
    parts.push(
      `${agentsLabel(date.added)} ${agree(date.added, "estrena", "estrenan")} turno ese día`,
    );
  }
  if (date.kept > 0) {
    parts.push(
      `${agentsLabel(date.kept)} ${agree(date.kept, "conserva", "conservan")} la jornada anterior`,
    );
  }
  return parts.join(" · ");
}

export function ShiftTemplatePropagationPreview({
  templateName,
  previous,
  next,
  from,
  agentCount,
  isReviewing,
  preview,
  isPropagating,
  applied,
  savedAlready,
  error,
  onBack,
  onConfirm,
  onClose,
}: ShiftTemplatePropagationPreviewProps) {
  if (applied !== null) {
    const outcome = shiftPropagationOutcome(applied.result);

    return (
      <div className="mt-4 flex flex-col gap-4">
        {/* El error con semanas aplicadas no es un fallo limpio: hay que decir hasta dónde se
            escribió, porque reintentar sobre lo ya escrito no rompe nada pero nadie lo sabe si no
            se le dice. */}
        {error !== null && (
          <ErrorState
            message={`${error.message} El turno quedó guardado y se reprogramaron ${applied.appliedWeeks.length} de las ${preview?.weeks.length ?? applied.appliedWeeks.length} semanas revisadas; el resto se corrige desde la grilla.`}
          />
        )}

        <p className="text-[13px] text-[var(--text)]">
          {templateName} quedó guardado con la jornada nueva.{" "}
          {outcome.assignedAgents === 0
            ? "Ningún agente quedó reprogramado."
            : outcome.assignedAgents === 1
              ? "1 agente quedó reprogramado en al menos un día."
              : `${outcome.assignedAgents} agentes quedaron reprogramados en al menos un día.`}
        </p>

        {outcome.skippedAgents.length > 0 && (
          <section className="flex flex-col gap-1.5">
            <h3 className={SECTION_TITLE_CLASS}>Agentes que quedaron afuera</h3>
            <ul className={`flex flex-col gap-1 ${HINT_CLASS}`}>
              {outcome.skippedAgents.map((it) => (
                <li key={it.reason}>
                  {agentsLabel(it.agents)}: {it.reason}
                </li>
              ))}
            </ul>
          </section>
        )}

        {outcome.skippedDates.length > 0 && (
          <section className="flex flex-col gap-1.5">
            <h3 className={SECTION_TITLE_CLASS}>Días que quedaron afuera</h3>
            <ul className={`flex flex-col gap-1 ${HINT_CLASS}`}>
              {outcome.skippedDates.map((it) => (
                <li key={`${it.date}|${it.reason}`}>
                  {formatOpsDayLabel(it.date)} · {agentsLabel(it.agents)}: {it.reason}
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="flex items-center justify-end gap-2.5 border-t border-[var(--divider)] pt-4">
          <Button type="button" onClick={onClose}>
            Cerrar
          </Button>
        </div>
      </div>
    );
  }

  // Ninguna semana de la ventana se pudo leer: no es "no pasa nada", es "no se sabe". Decirlo como
  // un vacío sería afirmar que la reprogramación no alcanza a nadie sin haber podido mirar.
  const nothingRead =
    preview !== null &&
    preview.weeks.length === 0 &&
    preview.publishedWeeks.length === 0 &&
    preview.uncheckedWeeks > 0;

  return (
    <div className="mt-4 flex flex-col gap-4">
      <p className={HINT_CLASS}>
        {savedAlready
          ? `${templateName} ya quedó guardado con la jornada nueva, pero la reprogramación no llegó a aplicarse.`
          : `Antes de guardar: así queda ${templateName} y esto es lo que alcanza la reprogramación.`}
      </p>

      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-[13px] text-[var(--text)]">
        <dt className="text-[var(--neutral-700)]">Jornada actual</dt>
        <dd>{shiftLabel(previous)}</dd>
        <dt className="text-[var(--neutral-700)]">Jornada nueva</dt>
        <dd className="font-medium">{shiftLabel(next)}</dd>
        <dt className="text-[var(--neutral-700)]">Se reprograma desde</dt>
        <dd>
          {formatOpsDayLabel(from)} · {agentsLabel(agentCount)}
        </dd>
      </dl>

      {isReviewing && <OpsSkeleton rows={4} label="Revisando el impacto…" />}

      {!isReviewing && error !== null && <ErrorState message={error.message} />}

      {!isReviewing && nothingRead && (
        <ErrorState message="No se pudo leer ninguna de las semanas revisadas, así que no hay forma de saber a quiénes alcanza. Volvé y probá de nuevo, o guardá solo el turno de la biblioteca." />
      )}

      {!isReviewing && !nothingRead && preview !== null && (
        <>
          {preview.summary.dayCount === 0 ? (
            <EmptyState message="Ningún día de las semanas revisadas cambia de jornada con este turno." />
          ) : (
            <section className="flex flex-col gap-2">
              <h3 className={SECTION_TITLE_CLASS}>
                {preview.summary.dayCount === 1
                  ? "1 agente-día pasa a la jornada nueva"
                  : `${preview.summary.dayCount} agente-días pasan a la jornada nueva`}
              </h3>
              {/* El día de descanso llega como un día sin jornada (`shift: null`), así que la
                  cuenta de arriba lo mira como uno que estrena turno. El backend lo saltea —el
                  descanso le gana al turno— y el resultado lo va a informar con su fecha. No se
                  puede distinguir antes de mandar: `GET /programacion` no dice cuál es descanso. */}
              <p className={HINT_CLASS}>
                Los días de descanso quedan afuera aunque aparezcan en esta cuenta: el resultado va a
                decir cuáles fueron.
              </p>
              <ul className={`flex flex-col gap-2 ${HINT_CLASS}`}>
                {preview.weeks.map((week) => (
                  <li key={week.weekStart}>
                    <span className="font-medium text-[var(--text)]">
                      Semana del {formatOpsDate(week.weekStart)}
                    </span>
                    <ul className="mt-1 flex flex-col gap-0.5 pl-3">
                      {week.dates.map((date) => (
                        <li key={date.date}>
                          {formatOpsDayLabel(date.date)} · {datePropagationLabel(date)}
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Lo que el lote **no** toca, dicho antes de confirmar: son los tres casos donde alguien
              podría leer "se reprogramó todo" y no sería cierto. */}
          {preview.summary.keptCount > 0 && (
            <p className={NOTICE_CLASS}>
              {preview.summary.keptCount === 1
                ? "1 agente-día conserva su jornada anterior"
                : `${preview.summary.keptCount} agente-días conservan su jornada anterior`}
              : el turno nuevo ya no incluye esos días, así que la reprogramación no los toca. Para
              quitarles la jornada hay que editarlos desde la grilla.
            </p>
          )}

          {preview.summary.outsideActivities > 0 && (
            <section className="flex flex-col gap-1.5">
              <h3 className={SECTION_TITLE_CLASS}>Actividades que quedan fuera del turno nuevo</h3>
              {/* El dato duro primero y la consecuencia después: las actividades no se borran
                  —`POST /asignaciones-turno` escribe la jornada, no la programación—, pero quedan
                  fuera de la franja del turno y hay que reacomodarlas a mano. */}
              <p className={HINT_CLASS}>
                No se borran: quedan programadas fuera de la jornada y hay que reacomodarlas en la
                grilla. Las que caen dentro del turno nuevo se conservan tal cual.
              </p>
              <ul className={`flex flex-col gap-1 ${HINT_CLASS}`}>
                {preview.weeks.flatMap((week) =>
                  week.outside.map((agent) => (
                    <li key={`${week.weekStart}|${agent.agentId}`}>
                      {agent.agentName} · semana del {formatOpsDate(week.weekStart)} ·{" "}
                      {agent.activities === 1
                        ? "1 actividad fuera"
                        : `${agent.activities} actividades fuera`}
                    </li>
                  )),
                )}
              </ul>
            </section>
          )}

          {preview.publishedWeeks.length > 0 && (
            <p className={NOTICE_CLASS}>
              {preview.publishedWeeks.length === 1
                ? "1 semana de la ventana ya está publicada y no se toca"
                : `${preview.publishedWeeks.length} semanas de la ventana ya están publicadas y no se tocan`}{" "}
              ({preview.publishedWeeks.map((it) => formatOpsDate(it)).join(", ")}). Cambiar una
              semana publicada exige motivo y aviso al agente, que es otra operación.
            </p>
          )}

          {preview.uncheckedWeeks > 0 && (
            <p className={NOTICE_CLASS}>
              {preview.uncheckedWeeks === 1
                ? "No se pudo leer 1 semana de la ventana"
                : `No se pudieron leer ${preview.uncheckedWeeks} semanas de la ventana`}
              : lo que muestre esta vista previa puede quedarse corto.
            </p>
          )}

          {preview.missingAgents > 0 && (
            <p className={NOTICE_CLASS}>
              {agentsLabel(preview.missingAgents)}{" "}
              {preview.missingAgents === 1 ? "elegido no aparece" : "elegidos no aparecen"} en las
              semanas leídas de esta campaña. Se {preview.missingAgents === 1 ? "lo" : "los"} va a
              intentar igual y el resultado va a decir si {preview.missingAgents === 1
                ? "quedó"
                : "quedaron"}{" "}
              afuera y por qué.
            </p>
          )}
        </>
      )}

      <div className="flex items-center justify-end gap-2.5 border-t border-[var(--divider)] pt-4">
        {/* Con el turno ya guardado, "Volver" no tendría a qué volver —los campos ya se escribieron—
            y la biblioteca necesita recargarse: la salida es cerrar. */}
        <Button
          type="button"
          variant="secondary"
          onClick={savedAlready ? onClose : onBack}
          disabled={isPropagating}
        >
          {savedAlready ? "Cerrar" : "Volver"}
        </Button>
        <Button
          type="button"
          onClick={onConfirm}
          disabled={isReviewing || isPropagating || preview === null || nothingRead}
        >
          {isPropagating
            ? "Guardando…"
            : savedAlready
              ? "Reintentar reprogramación"
              : "Guardar y reprogramar"}
        </Button>
      </div>
    </div>
  );
}
