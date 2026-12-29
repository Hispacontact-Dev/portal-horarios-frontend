"use client";

import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/ErrorState";
import type { ClassifiedError } from "@/lib/api/errors";

import type { ShiftBulkApplied, ShiftBulkPreview } from "../../hooks/useShiftBulkAssignment";
import { weekStartOf } from "../../engine/week";
import type { IsoDate } from "../../types/primitives";
import {
  agentsLabel,
  agree,
  formatDateRangeLabel,
  formatOpsDate,
  formatOpsDayLabel,
} from "../../utils/format";
import { formatHours, formatWeekdayList, weekEndOf } from "../../utils/shiftAssignmentForm";
import type { ShiftPatternGroup } from "../../utils/shiftBulkAssignment";
import { shiftPropagationOutcome } from "../../utils/shiftTemplatePropagation";
import { OpsSkeleton } from "../shared/OpsSkeleton";

/**
 * Lo que el lote de la asignación masiva va a hacer, y después lo que hizo (T-037).
 *
 * Presentacional y nada más: recibe lo revisado y lo aplicado, no pide ni escribe. El estado vive en
 * `useShiftBulkAssignment` y quien orquesta las dos etapas es `ShiftBulkAssignmentForm`.
 *
 * **La revisión no promete el resultado.** No hay *dry-run* en el backend: lo único que se leyó es
 * el estado de cada semana del rango, así que acá se dice qué semanas se van a escribir y cuáles
 * quedan afuera, y se avisa que los agentes inactivos y los días de descanso recién se saben al
 * aplicar. Decir "no se va a saltear a nadie" sería inventar.
 */
interface ShiftBulkAssignmentReviewProps {
  /** Cuántos agentes recibieron la selección. */
  agentCount: number;
  /** Las jornadas del patrón, una por plantilla elegida. */
  groups: readonly ShiftPatternGroup[];
  /** Las horas por semana que el patrón le deja a cada agente, o `null` si no se puede derivar. */
  weeklyHours: number | null;
  /** Desde qué día se asigna y cuántas semanas abarca. */
  from: IsoDate;
  weeks: number;
  isReviewing: boolean;
  /** Lo que dio la revisión, o `null` mientras no haya vuelto. */
  preview: ShiftBulkPreview | null;
  isAssigning: boolean;
  /** Lo que el lote dejó escrito, o `null` mientras no se confirmó. */
  applied: ShiftBulkApplied | null;
  error: ClassifiedError | null;
  /** Vuelve a leer el estado de las semanas. */
  onRetryReview: () => void;
  /**
   * Vuelve a mandar el lote.
   *
   * Es otro que `onRetryReview` a propósito: `review` cuenta sus fallas como semanas sin leer y
   * nunca deja un error, así que el error que se ve en esta etapa es siempre el de la escritura, y
   * releer las semanas no lo resuelve.
   */
  onRetryAssign: () => void;
  /** Vuelve al formulario para cambiar la selección. */
  onBack: () => void;
  onConfirm: () => void;
  onClose: () => void;
}

const NOTICE_CLASS =
  "border border-[var(--divider)] bg-[var(--accent-100)] px-3 py-2 text-[12px] text-[var(--text)]";
const SECTION_TITLE_CLASS = "text-[13px] font-semibold text-[var(--text)]";
const MUTED_CLASS = "text-[12px] text-[var(--neutral-700)]";

/** Una jornada del patrón, escrita: "Mañana · 07:00–15:00 · lunes, martes y miércoles". */
function groupLabel(group: ShiftPatternGroup): string {
  return `${group.template.name} · ${group.template.start}–${group.template.end} · ${formatWeekdayList(group.weekdays)}`;
}

/** El rango de una semana, escrito como lo escribe el selector: "21/12/2026 – 27/12/2026". */
function weekLabel(weekStart: IsoDate): string {
  return formatDateRangeLabel(weekStart, weekEndOf(weekStart));
}

/** El conteo de semanas con su sustantivo: "1 semana", "5 semanas". */
function weeksLabel(count: number): string {
  return count === 1 ? "1 semana" : `${count} semanas`;
}

export function ShiftBulkAssignmentReview({
  agentCount,
  groups,
  weeklyHours,
  from,
  weeks,
  isReviewing,
  preview,
  isAssigning,
  applied,
  error,
  onRetryReview,
  onRetryAssign,
  onBack,
  onConfirm,
  onClose,
}: ShiftBulkAssignmentReviewProps) {
  // El lote ya se mandó: lo que importa es qué quedó escrito, no qué se iba a escribir.
  if (applied !== null) {
    const outcome = shiftPropagationOutcome(applied.result);
    const partial = applied.appliedWeeks.length < applied.plannedWeeks.length;

    return (
      <div className="flex flex-col gap-4">
        {/* "Aceptó" y no "quedó asignado": el backend suma el agente a `assigned_agent_ids` después
            de la transacción sin mirar cuántos días escribió, así que un agente cuyos días eran
            todos descanso vuelve en esa lista igual (ver `shiftAssignmentOutcome` de T-036). Lo que
            se puede afirmar es que el lote lo aceptó; qué días quedaron afuera va abajo. */}
        <p className="text-[13px] text-[var(--text)]">
          {outcome.assignedAgents === 0
            ? "El servidor no aceptó a ningún agente."
            : `${agentsLabel(outcome.assignedAgents)} ${agree(outcome.assignedAgents, "entró", "entraron")} en la asignación.`}
        </p>

        {/* Con denominador: "3 semanas" sin decir de cuántas no alcanza para saber si falta algo. */}
        {partial && (
          <div className={NOTICE_CLASS} role="alert">
            <p>
              Se {agree(applied.appliedWeeks.length, "escribió", "escribieron")}{" "}
              {applied.appliedWeeks.length} de {weeksLabel(applied.plannedWeeks.length)}. La semana
              en la que se cortó puede haber quedado con parte del patrón escrita
              {applied.plannedWeeks.length - applied.appliedWeeks.length > 1
                ? "; las siguientes no se tocaron."
                : "."}
            </p>
            <p className="mt-1">
              Reintentar sigue por las semanas que faltan, sin reescribir las que ya entraron.
            </p>
            {error !== null && <p className="mt-1">{error.message}</p>}
          </div>
        )}

        {outcome.skippedAgents.length > 0 && (
          <section className="flex flex-col gap-1.5">
            <h3 className={SECTION_TITLE_CLASS}>Agentes que quedaron afuera</h3>
            <ul className="flex flex-col gap-1 text-[12px] text-[var(--text)]">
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
            <ul className="flex flex-col gap-1 text-[12px] text-[var(--text)]">
              {outcome.skippedDates.map((it) => (
                <li key={`${it.date}-${it.reason}`}>
                  {formatOpsDayLabel(it.date)} · {agentsLabel(it.agents)}: {it.reason}
                </li>
              ))}
            </ul>
          </section>
        )}

        {!partial && outcome.skippedAgents.length === 0 && outcome.skippedDates.length === 0 && (
          <p className={MUTED_CLASS}>No se salteó ningún agente ni ningún día.</p>
        )}

        <footer className="flex flex-wrap items-center justify-end gap-2 pt-1">
          {partial && (
            <Button variant="secondary" onClick={onConfirm} disabled={isAssigning}>
              {isAssigning ? "Reintentando…" : "Reintentar"}
            </Button>
          )}
          <Button onClick={onClose}>Cerrar</Button>
        </footer>
      </div>
    );
  }

  // Ninguna semana se pudo leer: no es que no haya nada que escribir, es que no se sabe. La salida
  // de uno es cambiar el rango y la del otro es volver a leer, así que no pueden decir lo mismo.
  const nothingRead =
    preview !== null &&
    preview.draftWeeks.length === 0 &&
    preview.publishedWeeks.length === 0 &&
    preview.uncheckedWeeks > 0;
  // Se leyó, y ninguna de las semanas está en construcción: confirmar no haría nada.
  const nothingToWrite = preview !== null && preview.draftWeeks.length === 0 && !nothingRead;
  // La semana que el rango recorta, si es que se va a escribir: la de la fecha elegida, cuando esa
  // fecha no es su lunes. `null` cuando no hay recorte o cuando esa semana quedó afuera del lote.
  const firstWeekMonday = weekStartOf(from);
  const clippedWeek =
    firstWeekMonday !== from && preview !== null && preview.draftWeeks.includes(firstWeekMonday)
      ? firstWeekMonday
      : null;

  return (
    <div className="flex flex-col gap-4">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[13px]">
        <dt className={MUTED_CLASS}>Agentes</dt>
        <dd>{agentsLabel(agentCount)}</dd>

        <dt className={MUTED_CLASS}>Desde</dt>
        <dd>
          {formatOpsDayLabel(from)}
          {weeks === 1 ? " · 1 semana" : ` · ${weeks} semanas`}
        </dd>

        <dt className={MUTED_CLASS}>Patrón</dt>
        <dd>
          <ul className="flex flex-col gap-0.5">
            {groups.map((group) => (
              <li key={group.template.id}>{groupLabel(group)}</li>
            ))}
          </ul>
        </dd>

        {weeklyHours !== null && (
          <>
            <dt className={MUTED_CLASS}>Por semana</dt>
            {/* Por agente y no del lote: es la cifra que se compara contra el contrato de cada uno.
                Y nominal: la primera semana puede entrar recortada y los descansos salen después. */}
            <dd>hasta {formatHours(weeklyHours)} a cada agente</dd>
          </>
        )}
      </dl>

      {isReviewing && <OpsSkeleton rows={3} label="Revisando las semanas…" />}

      {!isReviewing && error !== null && (
        <ErrorState message={error.message} onRetry={onRetryAssign} />
      )}

      {!isReviewing && nothingRead && (
        <ErrorState
          message="No se pudo leer ninguna de las semanas elegidas, así que no se sabe si están publicadas."
          onRetry={onRetryReview}
        />
      )}

      {!isReviewing && preview !== null && (
        <div className="flex flex-col gap-3">
          {preview.draftWeeks.length > 0 && (
            <section className="flex flex-col gap-1.5">
              <h3 className={SECTION_TITLE_CLASS}>
                {preview.draftWeeks.length === 1
                  ? "La semana que se va a escribir"
                  : "Las semanas que se van a escribir"}
              </h3>
              <ul className="flex flex-col gap-1 text-[12px] text-[var(--text)]">
                {preview.draftWeeks.map((week) => (
                  <li key={week}>{weekLabel(week)}</li>
                ))}
              </ul>
            </section>
          )}

          {nothingToWrite && (
            <p className={NOTICE_CLASS} role="status">
              Ninguna de las semanas elegidas está en construcción, así que no hay nada que escribir.
              Elegí otro rango.
            </p>
          )}

          {/* La semana de la fecha elegida arranca en esa fecha y no en su lunes: los días del
              patrón anteriores no se escriben. Solo se dice cuando esa semana es de las que se van a
              escribir: si quedó afuera por estar publicada, el recorte no le pasa a ninguna. */}
          {clippedWeek !== null && (
            <p className={NOTICE_CLASS} role="status">
              La semana del {weekLabel(clippedWeek)} cuenta desde el {formatOpsDate(from)}: los días
              del patrón anteriores a esa fecha no se escriben.
            </p>
          )}

          {preview.publishedWeeks.length > 0 && (
            <p className={NOTICE_CLASS} role="status">
              {preview.publishedWeeks.length === 1
                ? "Esta semana ya está publicada y queda afuera del lote: "
                : "Estas semanas ya están publicadas y quedan afuera del lote: "}
              {preview.publishedWeeks.map(weekLabel).join(" · ")}.
            </p>
          )}

          {preview.uncheckedWeeks > 0 && (
            <p className={NOTICE_CLASS} role="status">
              {preview.uncheckedWeeks === 1
                ? "No se pudo leer 1 semana del rango, así que no se sabe si está publicada: queda afuera del lote."
                : `No se pudieron leer ${preview.uncheckedWeeks} semanas del rango, así que no se sabe si están publicadas: quedan afuera del lote.`}
            </p>
          )}

          {/* Lo que la revisión no puede saber, dicho antes de confirmar y no después. */}
          <p className={MUTED_CLASS}>
            A quiénes se saltea por estar inactivos y qué días quedan afuera por descanso lo resuelve
            el servidor al aplicar: se informa en el resultado.
          </p>
        </div>
      )}

      <footer className="flex flex-wrap items-center justify-end gap-2 pt-1">
        <Button variant="secondary" onClick={onBack} disabled={isAssigning}>
          Volver
        </Button>
        <Button
          onClick={onConfirm}
          disabled={isAssigning || isReviewing || preview === null || nothingToWrite}
        >
          {isAssigning ? "Asignando…" : "Asignar turnos"}
        </Button>
      </footer>
    </div>
  );
}
