"use client";

import { Button } from "@/components/ui/Button";

import type { AgentFormConfirmation } from "../../hooks/useAgentForm";
import type { Activity } from "../../types/activity";
import { formatOpsDate, formatOpsWeekday } from "../../utils/format";

/**
 * Lo que la edición arrastra, antes de guardarla (T-016, puntos 2 y 3 del desglose).
 *
 * **Advierte, no bloquea.** Quien está mirando la pantalla es quien sabe si el dato del maestro
 * estaba mal cargado; lo que no puede pasar es que se entere después. Y lo que este paso no hace es
 * arreglar la programación: reacomodar celdas es la grilla (BL-06), así que el aviso dice dónde
 * mirar y nada más.
 */
interface AgentEditConfirmationProps {
  confirmation: AgentFormConfirmation;
  /** El nombre de la campaña a la que se estaría moviendo al agente. */
  nextCampaignName: string;
  /**
   * El catálogo de la campaña **original**, para nombrar lo que se quita: las actividades quitadas
   * son de esa campaña, y si la edición cambia de campaña el catálogo nuevo ya no las conoce.
   */
  originalActivities: readonly Activity[];
  isSubmitting: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Los días de una semana, escritos como se leen: "lunes 15/12/2026, martes 16/12/2026". */
function formatDays(dates: readonly string[]): string {
  return dates.map((date) => `${formatOpsWeekday(date)} ${formatOpsDate(date)}`).join(", ");
}

export function AgentEditConfirmation({
  confirmation,
  nextCampaignName,
  originalActivities,
  isSubmitting,
  onConfirm,
  onCancel,
}: AgentEditConfirmationProps) {
  const { removedActivityIds, impact, campaignChanged } = confirmation;

  // Sin catálogo cae en el id, igual que `resolveCellLabel`: el aviso es más útil con un id crudo
  // que sin la línea.
  function activityName(activityId: string): string {
    return originalActivities.find((it) => it.id === activityId)?.name ?? activityId;
  }

  const removedNames = removedActivityIds.map(activityName).join(", ");
  const totalWeeks = impact.weeks.length;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 text-[13px] text-[var(--text)]">
        {campaignChanged && (
          <>
            <p>
              Al mover al agente a {nextCampaignName}, sus actividades pasan a ser las que elegiste:
              las que tenía en su campaña anterior dejan de estar habilitadas.
            </p>
            <p>
              Lo que ya tenga programado en la campaña anterior <strong>no se borra</strong>: queda
              como está y hay que revisarlo en la programación de esas semanas.
            </p>
          </>
        )}

        {removedActivityIds.length > 0 && !campaignChanged && (
          <p>
            La edición le quita {removedActivityIds.length === 1 ? "la actividad" : "las actividades"}{" "}
            {removedNames}. No se le va a poder programar más.
          </p>
        )}

        {totalWeeks > 0 ? (
          <>
            <p>
              Ya {totalWeeks === 1 ? "hay una semana en construcción" : `hay ${totalWeeks} semanas en construcción`}{" "}
              con esas actividades programadas:
            </p>
            <ul className="flex flex-col gap-1 border-l-2 border-[var(--accent)] pl-3">
              {impact.weeks.map((week) => (
                <li key={week.weekStart}>
                  <span className="font-medium">Semana del {formatOpsDate(week.weekStart)}</span>:{" "}
                  {formatDays(week.dates)} ({week.activityIds.map(activityName).join(", ")})
                </li>
              ))}
            </ul>
            {/* Dice dónde mirar y nada más: reasignar celdas es la grilla (BL-06) y todavía no
                existe, así que prometer la acción sería mandar a alguien a una pantalla vacía. */}
            <p className="text-[var(--neutral-700)]">
              Esas celdas quedan apuntando a una actividad que el agente ya no puede hacer: revisalas
              en la programación de esas semanas.
            </p>
          </>
        ) : (
          <p className="text-[var(--neutral-700)]">
            No hay nada programado con esas actividades en las semanas en construcción que se
            revisaron.
          </p>
        )}

        {/* Una lectura caída no se tapa: "no hay impacto" sería una afirmación que no se puede
            sostener, y quien guarda tiene que saber que la revisión quedó incompleta. */}
        {impact.uncheckedWeeks > 0 && (
          <p className="text-[var(--accent-800)]">
            {impact.uncheckedWeeks === 1
              ? "No se pudo revisar 1 de las semanas"
              : `No se pudieron revisar ${impact.uncheckedWeeks} de las semanas`}
            : puede haber programación afectada que no aparece acá.
          </p>
        )}
      </div>

      <div className="flex items-center justify-end gap-2.5 border-t border-[var(--divider)] pt-4">
        <Button type="button" variant="secondary" onClick={onCancel} disabled={isSubmitting}>
          Volver
        </Button>
        <Button type="button" onClick={onConfirm} disabled={isSubmitting}>
          {isSubmitting ? "Guardando…" : "Guardar de todas formas"}
        </Button>
      </div>
    </div>
  );
}
