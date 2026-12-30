"use client";

import { useEffect, useRef } from "react";


import { useAgentActivityImpact } from "../../hooks/useAgentActivityImpact";
import type { Activity } from "../../types/activity";
import type { Agent } from "../../types/agent";
import { formatOpsDate } from "../../utils/format";
import { OpsModal } from "../shared/OpsModal";
import { ConfirmDialog } from "../shared/ConfirmDialog";

/**
 * Quitarle una actividad a un agente desde la lista: revisa antes si ya la tiene programada (T-016).
 *
 * Si no la tiene, la quita sin preguntar. Si la tiene, o si alguna semana no se pudo revisar, lo dice y
 * deja decidir. Se monta con el pedido y se desmonta con la respuesta.
 */
interface AgentActivityRemovalProps {
  agent: Agent;
  activity: Activity;
  onConfirm: () => void;
  onClose: () => void;
}

export function AgentActivityRemoval({
  agent,
  activity,
  onConfirm,
  onClose,
}: AgentActivityRemovalProps) {
  const { impact, check } = useAgentActivityImpact(agent.campaign_id, agent.id);
  const checkRef = useRef(check);
  const confirmRef = useRef(onConfirm);
  confirmRef.current = onConfirm;

  useEffect(() => {
    void checkRef.current([activity.id]);
  }, [activity.id]);

  const isClear = impact !== null && impact.weeks.length === 0 && impact.uncheckedWeeks === 0;
  useEffect(() => {
    if (isClear) confirmRef.current();
  }, [isClear]);

  if (impact === null || isClear) return null;

  return (
    <OpsModal isOpen onClose={onClose}>
      <ConfirmDialog
        title={`Quitar ${activity.name}`}
        confirmLabel="Quitar igual"
        onConfirm={onConfirm}
        onClose={onClose}
      >
        {impact.weeks.length > 0 && (
          <p>
            {agent.full_name} ya la tiene programada en{" "}
            {impact.weeks
              .map((week) => `la semana del ${formatOpsDate(week.weekStart)}`)
              .join(", ")}
            . Lo programado no se borra: hay que cambiarlo en Programación.
          </p>
        )}
        {impact.uncheckedWeeks > 0 && (
          <p className="mt-2 text-[var(--accent-800)]">
            No se pudo revisar toda la programación: puede haber más semanas con esta actividad.
          </p>
        )}
      </ConfirmDialog>
    </OpsModal>
  );
}
