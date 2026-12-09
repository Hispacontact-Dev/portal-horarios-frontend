"use client";

import { useState } from "react";

import { AgentMultiSelect } from "../components/shared/AgentMultiSelect";
import { OpsPageHeader } from "../components/layout/OpsPageHeader";
import { opsSectionByKey } from "../utils/sections";

/**
 * Banco de pruebas del selector múltiple de agentes (T-012).
 *
 * **Es provisional y se va.** La pantalla de verdad de esta ruta es la lista de agentes de T-013,
 * que reemplaza todo este archivo. Existe porque el "Hecho cuando" de T-012 pide un selector que
 * se use "en turnos y descansos sin cambios" y esas pantallas son BL-04 y BL-05: sin un consumidor
 * real el selector no se puede comprobar en pantalla, y un componente que nadie montó es un andamio
 * que su pantalla reescribe.
 *
 * Va sin filtro de campaña (`campaignId={null}`, todas) porque el combo de campañas es T-022: lo
 * que se comprueba acá es el selector, no el contexto que después se lo va a pasar.
 */
export function AgentesView() {
  const section = opsSectionByKey("agentes");
  const [agentIds, setAgentIds] = useState<string[]>([]);

  return (
    <div className="flex flex-col gap-[22px]">
      <OpsPageHeader section={section} />

      <section className="panel anim-up px-[22px] py-5" style={{ animationDelay: ".1s" }}>
        <header className="mb-3">
          <h2 className="text-[13px] font-semibold tracking-wide text-[var(--text)]">
            Selector múltiple de agentes
          </h2>
          <p className="mt-0.5 text-[12px] text-[var(--neutral-700)]">
            Todas las campañas. La lista de agentes definitiva llega en una tarea próxima.
          </p>
        </header>

        <AgentMultiSelect campaignId={null} value={agentIds} onChange={setAgentIds} />
      </section>

      {/* Lo que el flujo de asignación masiva enviaría como `agent_ids`: es la única forma de ver
          desde la pantalla que la selección sale del componente y no se queda adentro. */}
      <section className="panel anim-up px-[22px] py-4" style={{ animationDelay: ".15s" }}>
        <h2 className="text-[13px] font-semibold tracking-wide text-[var(--text)]">
          Selección devuelta
        </h2>
        <p className="mt-1 break-words text-[12px] text-[var(--neutral-700)]">
          {agentIds.length === 0 ? "Sin agentes seleccionados" : agentIds.join(", ")}
        </p>
      </section>
    </div>
  );
}
