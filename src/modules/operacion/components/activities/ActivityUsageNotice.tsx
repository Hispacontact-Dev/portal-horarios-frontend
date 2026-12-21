"use client";

import type { ActivityUsage } from "../../hooks/useActivityUsage";
import { formatOpsDate, formatOpsWeekday } from "../../utils/format";

/**
 * Qué programación ya armada toca un cambio de configuración de una actividad (T-029).
 *
 * Es el mismo aviso en los dos lugares donde la tarea lo pide —retirar la actividad del catálogo y
 * cambiar si suma en la cobertura— porque la pregunta que contesta es una sola. Lo que cambia entre
 * los dos es la frase que lo encabeza, que la pone quien lo usa: acá no se decide qué significa el
 * conteo, solo se muestra.
 *
 * **No bloquea y no promete arreglar nada.** Dice dónde mirar: reacomodar celdas es la grilla
 * (BL-06) y todavía no existe, así que ofrecer la acción mandaría a alguien a una pantalla vacía.
 * Mismo criterio que `AgentEditConfirmation`.
 */
interface ActivityUsageNoticeProps {
  /** La revisión todavía está en vuelo: son cinco lecturas, una por semana de la ventana. */
  isChecking: boolean;
  /** El resultado, o `null` si todavía no se revisó nada. */
  usage: ActivityUsage | null;
  /**
   * Cuántos agentes activos tienen la actividad habilitada, o `null` si ese conteo no se pudo
   * afirmar (el maestro no llegó).
   *
   * Es un número distinto del de `usage.agents`: este sale del maestro —quién *podría* tenerla
   * programada— y aquel de la programación —quién la tiene de verdad—. El desglose de la tarea pide
   * "cuántos agentes y celdas la usan", y los dos lados contestan cosas que no se deducen una de la
   * otra: una actividad puede estar habilitada en veinte agentes y no estar programada en ninguno.
   */
  enabledAgents: number | null;
}

/** Los días de una semana, escritos como se leen: "lunes 15/12/2026, martes 16/12/2026". */
function formatDays(dates: readonly string[]): string {
  return dates.map((date) => `${formatOpsWeekday(date)} ${formatOpsDate(date)}`).join(", ");
}

function cellsLabel(cells: number): string {
  return cells === 1 ? "1 celda" : `${cells} celdas`;
}

function agentsLabel(agents: number): string {
  return agents === 1 ? "1 agente" : `${agents} agentes`;
}

export function ActivityUsageNotice({
  isChecking,
  usage,
  enabledAgents,
}: ActivityUsageNoticeProps) {
  return (
    <div className="flex flex-col gap-2 text-[13px] text-[var(--text)]">
      {enabledAgents !== null && (
        <p>
          {enabledAgents === 0
            ? "Ningún agente activo la tiene habilitada."
            : `${agentsLabel(enabledAgents)} ${enabledAgents === 1 ? "activo la tiene" : "activos la tienen"} habilitada.`}
        </p>
      )}

      {/* `role="status"` para que el resultado se anuncie cuando llega: aparece solo, sin que nadie
          navegue hasta acá. */}
      <div role="status" className="flex flex-col gap-2">
        {/* `usage === null` cuenta como "revisando": el efecto que dispara la revisión corre después
            del primer pintado, y sin esto el aviso aparecería vacío ese frame. */}
        {(isChecking || usage === null) && (
          <p className="text-[var(--neutral-700)]">
            Revisando la programación de las próximas semanas…
          </p>
        )}

        {/* Ninguna semana leída: no hay nada que afirmar en ningún sentido, ni siquiera que no haya
            programación. Es lo único que se dice, y el aviso de abajo explica por qué. */}
        {!isChecking && usage !== null && usage.checkedWeeks === 0 && (
          <p className="text-[var(--accent-800)]">
            No se pudo revisar la programación de ninguna de las próximas semanas.
          </p>
        )}

        {!isChecking && usage !== null && usage.checkedWeeks > 0 && usage.cells === 0 && (
          <p className="text-[var(--neutral-700)]">
            No hay nada programado con esta actividad en las semanas en construcción que se pudieron
            revisar.
          </p>
        )}

        {!isChecking && usage !== null && usage.cells > 0 && (
          <>
            <p>
              Ya hay{" "}
              <strong>
                {/* "al menos" cuando quedaron semanas sin leer: el total que se muestra es un piso,
                    no el número completo. */}
                {usage.uncheckedWeeks > 0 ? "al menos " : ""}
                {cellsLabel(usage.cells)} programada{usage.cells === 1 ? "" : "s"}
              </strong>{" "}
              con esta actividad, en {agentsLabel(usage.agents)} y{" "}
              {usage.weeks.length === 1
                ? "una semana en construcción"
                : `${usage.weeks.length} semanas en construcción`}
              :
            </p>
            <ul className="flex flex-col gap-1 border-l-2 border-[var(--accent)] pl-3">
              {usage.weeks.map((week) => (
                <li key={week.weekStart}>
                  <span className="font-medium">Semana del {formatOpsDate(week.weekStart)}</span>:{" "}
                  {cellsLabel(week.cells)} en {agentsLabel(week.agentIds.length)} (
                  {formatDays(week.dates)})
                </li>
              ))}
            </ul>
          </>
        )}

        {/* Una lectura caída no se tapa: quien decide tiene que saber que la revisión quedó
            incompleta. Con la ventana entera caída el mensaje ya lo dijo arriba, así que acá solo
            se agrega lo que falta. */}
        {!isChecking && usage !== null && usage.uncheckedWeeks > 0 && (
          <p className="text-[var(--accent-800)]">
            {usage.checkedWeeks === 0
              ? "Puede haber programación afectada que no aparece acá."
              : `${
                  usage.uncheckedWeeks === 1
                    ? "1 semana quedó sin revisar"
                    : `${usage.uncheckedWeeks} semanas quedaron sin revisar`
                }: puede haber programación afectada que no aparece acá.`}
          </p>
        )}
      </div>
    </div>
  );
}
