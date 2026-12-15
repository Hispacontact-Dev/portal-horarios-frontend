"use client";

import { Button } from "@/components/ui/Button";

import type { AgentBulkSubmitState } from "../../hooks/useAgentBulkSubmit";

/**
 * En qué terminó la carga del lote (T-020).
 *
 * **Lo que cuenta es lo que contestó el backend, no lo que la vista previa prometía.** La revisión
 * previa se hace contra una foto del maestro que puede tener minutos: un agente creado mientras se
 * llenaba el archivo aparece acá como fila saltada, y por eso cada una viaja con su línea y el motivo
 * que dio el backend, sin reescribirlo.
 *
 * La descarga del archivo con las filas fallidas y el registro en el historial son de T-021.
 */
interface AgentBulkResultProps {
  state: AgentBulkSubmitState;
  /** Vuelve a dejar la pantalla lista para otro archivo. */
  onAnother: () => void;
}

const MUTED = "text-[var(--neutral-700)]";

export function AgentBulkResult({ state, onAnother }: AgentBulkResultProps) {
  const created = state.created.length;
  const skipped = state.skipped.length;

  return (
    <div className="flex flex-col gap-3 text-[13px]">
      <div className="flex flex-wrap gap-5 border-y border-[var(--divider)] py-2.5">
        <p>
          <span className="font-heading text-[20px] font-semibold tabular-nums">{created}</span>
          <span className={`ml-1.5 ${MUTED}`}>
            {created === 1 ? "agente creado" : "agentes creados"}
          </span>
        </p>
        <p>
          <span className="font-heading text-[20px] font-semibold tabular-nums text-[var(--accent-800)]">
            {skipped}
          </span>
          <span className={`ml-1.5 ${MUTED}`}>
            {skipped === 1 ? "fila saltada" : "filas saltadas"}
          </span>
        </p>
      </div>

      {/* El corte va primero y como alerta: es lo único que deja el maestro en un estado que hay que
          ir a mirar, y decirlo después de los números haría leer el resultado como si estuviera
          completo. */}
      {state.stoppedAtLine !== null && (
        <div role="alert" className="flex flex-col gap-1 text-[var(--accent-800)]">
          {/* Sin mensaje propio cuando el corte es una sesión vencida: de eso ya avisó el cliente, y
              repetirlo acá sería el mismo problema contado dos veces. */}
          <p>
            {state.error === null
              ? "La carga se interrumpió antes de terminar."
              : `No se pudo terminar la carga: ${state.error.message}`}
          </p>
          <p>
            Se cortó en la línea {state.stoppedAtLine}: de ahí en adelante no se intentó nada, y esa
            tanda puede haber quedado cargada en parte. Revisá el maestro antes de volver a cargar el
            archivo, para no dar de alta dos veces a la misma gente.
          </p>
        </div>
      )}

      {skipped > 0 && (
        <div className="flex flex-col gap-1">
          <h4 className="font-semibold">Filas que el backend no cargó</h4>
          <ul className="flex flex-col gap-0.5">
            {state.skipped.map((row) => (
              <li key={row.row_number} className={MUTED}>
                <span className="font-medium text-[var(--text)]">Línea {row.row_number}</span>:{" "}
                {row.reason}
              </li>
            ))}
          </ul>
        </div>
      )}

      {state.error === null && skipped === 0 && created > 0 && (
        <p className={MUTED}>Entró todo el archivo: ya están en el maestro de la campaña.</p>
      )}

      <div className="flex justify-end">
        <Button type="button" variant="secondary" onClick={onAnother}>
          Cargar otro archivo
        </Button>
      </div>
    </div>
  );
}
