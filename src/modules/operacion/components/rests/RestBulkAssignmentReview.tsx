"use client";

import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/ErrorState";

import type { RestBulkAssignmentState } from "../../hooks/useRestBulkAssignment";
import type { IsoDate } from "../../types/primitives";
import { agentsLabel, agree, formatOpsDayLabel } from "../../utils/format";
import type { RestBulkAgent, RestBulkExclusion } from "../../utils/restBulkAssignment";
import { OpsSkeleton } from "../shared/OpsSkeleton";

/**
 * A quién alcanza el lote de descansos, y después qué quedó escrito (T-044).
 *
 * Presentacional y nada más: el estado vive en `useRestBulkAssignment` y quien orquesta las dos
 * etapas es `RestBulkAssignmentForm`.
 *
 * **Omitidos y conflictos van separados** porque piden cosas distintas: al omitido no hay nada que
 * hacerle —ya descansa, o no está activo—, y el conflicto es un hueco de la programación que alguien
 * tiene que mirar.
 */
interface RestBulkAssignmentReviewProps {
  date: IsoDate;
  statusName: string;
  bulk: RestBulkAssignmentState;
  /** Vuelve a leer la semana y a repartir la selección. */
  onReview: () => void;
  /** Vuelve al formulario para cambiar la selección. */
  onBack: () => void;
  onConfirm: () => void;
  onClose: () => void;
}

const NOTICE_CLASS =
  "border border-[var(--divider)] bg-[var(--accent-100)] px-3 py-2 text-[12px] text-[var(--text)]";
const SECTION_TITLE_CLASS = "text-[13px] font-semibold text-[var(--text)]";
const MUTED_CLASS = "text-[12px] text-[var(--neutral-700)]";
// Una campaña entera no entra en el panel: la lista se desplaza y los botones quedan a la vista.
const LIST_CLASS =
  "flex max-h-[180px] flex-col gap-1 overflow-y-auto text-[12px] text-[var(--text)]";

interface AgentListProps {
  title: string;
  agents: readonly (RestBulkAgent | RestBulkExclusion)[];
}

/** Una de las tres listas, con su conteo. Sin nadie no se pinta: un título con cero no informa. */
function AgentList({ title, agents }: AgentListProps) {
  if (agents.length === 0) return null;
  return (
    <section className="flex flex-col gap-1.5">
      <h3 className={SECTION_TITLE_CLASS}>{`${title} (${agents.length})`}</h3>
      <ul className={LIST_CLASS}>
        {agents.map((agent) => (
          <li key={agent.agentId}>
            {agent.fullName}
            {"reason" in agent && <span className={MUTED_CLASS}> · {agent.reason}</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function RestBulkAssignmentReview({
  date,
  statusName,
  bulk,
  onReview,
  onBack,
  onConfirm,
  onClose,
}: RestBulkAssignmentReviewProps) {
  const { preview, assignedCount } = bulk;

  if (bulk.isReviewing) return <OpsSkeleton rows={4} label="Revisando a quién alcanza el lote…" />;

  if (preview === null) {
    return (
      <div className="flex flex-col gap-4">
        <ErrorState
          message={bulk.reviewError?.message ?? "No se pudo revisar el lote."}
          onRetry={onReview}
        />
        <footer className="flex justify-end">
          <Button variant="secondary" onClick={onBack}>
            Volver
          </Button>
        </footer>
      </div>
    );
  }

  const { assignable, skipped, conflicts } = preview.plan;

  // El lote ya se mandó: lo que importa es qué quedó escrito, no qué se iba a escribir.
  if (assignedCount !== null) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-[13px] text-[var(--text)]" role="status">
          {`${agentsLabel(assignedCount)} ${agree(assignedCount, "quedó", "quedaron")} con descanso ` +
            `el ${formatOpsDayLabel(date)}, con el estado ${statusName}.`}
        </p>
        <AgentList title="Omitidos" agents={skipped} />
        <AgentList title="Conflictos" agents={conflicts} />
        {skipped.length === 0 && conflicts.length === 0 && (
          <p className={MUTED_CLASS}>No se omitió a nadie ni hubo conflictos.</p>
        )}
        <footer className="flex justify-end pt-1">
          <Button onClick={onClose}>Cerrar</Button>
        </footer>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-[13px] text-[var(--text)]">
        {`${formatOpsDayLabel(date)} · ${statusName}`}
      </p>

      {preview.isPublished ? (
        <p className={NOTICE_CLASS} role="status">
          La semana ya está publicada, así que no se pueden asignar descansos desde acá.
        </p>
      ) : assignable.length === 0 ? (
        <p className={NOTICE_CLASS} role="status">
          Ninguno de los agentes elegidos puede recibir el descanso ese día.
        </p>
      ) : (
        <p className={MUTED_CLASS}>
          El descanso ocupa el día completo: el turno que tengan ese día deja de mostrarse mientras
          el descanso esté puesto.
        </p>
      )}

      <AgentList
        title={preview.isPublished ? "Habrían recibido el descanso" : "Reciben el descanso"}
        agents={assignable}
      />
      <AgentList title="Omitidos" agents={skipped} />
      <AgentList title="Conflictos" agents={conflicts} />

      {/* No se reintenta a ciegas: si alcanzó a escribir una parte, la revisión nueva la muestra
          como omitida. */}
      {bulk.assignError !== null && (
        <div className={NOTICE_CLASS} role="alert">
          <p>No se pudo completar el lote: {bulk.assignError.message}</p>
          <p className="mt-1">
            Volvé a revisar antes de intentarlo otra vez: quienes hayan llegado a quedar con el
            descanso van a aparecer como omitidos.
          </p>
        </div>
      )}

      <footer className="flex flex-wrap items-center justify-end gap-2 pt-1">
        <Button variant="secondary" onClick={onBack} disabled={bulk.isAssigning}>
          Volver
        </Button>
        {bulk.assignError !== null ? (
          <Button onClick={onReview}>Volver a revisar</Button>
        ) : (
          <Button
            onClick={onConfirm}
            disabled={bulk.isAssigning || preview.isPublished || assignable.length === 0}
          >
            {bulk.isAssigning ? "Asignando…" : "Asignar descansos"}
          </Button>
        )}
      </footer>
    </div>
  );
}
