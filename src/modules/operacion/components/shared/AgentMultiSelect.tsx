"use client";

import { useMemo, useState } from "react";

import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Input } from "@/components/ui/Input";
import { Switch } from "@/components/ui/Switch";
import { cn } from "@/lib/utils/cn";

import { useAgents } from "../../hooks/useAgents";
import type { Agent } from "../../types/agent";
import { OpsSkeleton } from "./OpsSkeleton";

/**
 * Elegir varios agentes de una campaña: la base de las asignaciones masivas de turnos y descansos.
 *
 * **La selección es controlada y nada más.** `value` y `onChange` son de quien lo abre —el modal o
 * el panel lateral—, porque la selección es lo que ese flujo va a enviar a `/asignaciones-turno` o
 * a `/descansos`, que reciben `agent_ids` (Anexo A §4). La búsqueda y el "incluir inactivos" sí son
 * estado propio: son cómo se mira la lista, no parte de lo que el flujo envía, y arrastrarlos a
 * cada consumidor sería justo lo que el "se usa sin cambios" de la tarea pide evitar.
 *
 * **La campaña entra por prop.** El selector no trae su propio combo de campañas: quien lo abre ya
 * sabe en qué campaña está trabajando, y el contexto de campaña activa es T-022.
 *
 * ```tsx
 * const [agentIds, setAgentIds] = useState<string[]>([]);
 * // …
 * <AgentMultiSelect campaignId={campaignId} value={agentIds} onChange={setAgentIds} />
 * ```
 */
interface AgentMultiSelectProps {
  /** La campaña cuyos agentes se ofrecen, o `null` para no filtrar por campaña. */
  campaignId: string | null;
  /** Los `agent_id` seleccionados. */
  value: readonly string[];
  /** Devuelve la selección completa, no el agente que cambió. */
  onChange: (agentIds: string[]) => void;
  /** Clases del contenedor, para que el panel que lo envuelve decida su caja. */
  className?: string;
}

// Búsqueda insensible a acentos: "jose" tiene que encontrar a "José". Es la misma normalización que
// `lib/utils/audit.ts` usa para su buscador, copiada en vez de importada porque el módulo no se
// cuelga del dominio de auditoría por tres líneas (T-001 §1.2).
// Identidad estable para los estados sin datos: un `[]` nuevo por render invalidaría el `useMemo`
// del filtro en cada pasada. Mismo recurso que el `EMPTY` de `hooks/useProgramSelectors.ts`.
const NO_AGENTS: readonly Agent[] = [];

/**
 * El copy del vacío, armado con los dos filtros que de verdad se aplicaron.
 *
 * No sale del `emptyReason` del recurso porque ese sólo distingue "con filtro" de "sin filtro", y
 * acá hay dos filtros que dan cuatro vacíos distintos. Decirle "no hay agentes que cumplan" a
 * alguien que tiene el maestro vacío manda a buscar un filtro que no está puesto.
 */
function buildEmptyMessage(campaignId: string | null, includeInactive: boolean): string {
  if (campaignId !== null) {
    return includeInactive
      ? "No hay agentes en esta campaña"
      : "No hay agentes activos en esta campaña";
  }
  return includeInactive ? "Todavía no hay agentes en el maestro" : "No hay agentes activos";
}

function normalizeName(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

export function AgentMultiSelect({
  campaignId,
  value,
  onChange,
  className,
}: AgentMultiSelectProps) {
  const [query, setQuery] = useState("");
  const [includeInactive, setIncludeInactive] = useState(false);
  // El interruptor se traduce al `status` del contrato acá: el hook pide lo que va a la red, y
  // "incluir inactivos" es la pregunta de este selector, no un parámetro de la consulta.
  const { state, retry } = useAgents({ campaignId, status: includeInactive ? null : "active" });

  // El estado vacío igual trae su `data`, así que la lista sale de los dos estados con datos.
  const agents: readonly Agent[] =
    state.status === "success" || state.status === "empty" ? state.data : NO_AGENTS;

  // El filtro de texto se resuelve acá y no en el backend: `GET /agentes` no tiene parámetro de
  // búsqueda (Anexo A §4), así que se filtra lo que ya respondió.
  const visible = useMemo(() => {
    const needle = normalizeName(query.trim());
    if (needle === "") return agents;
    return agents.filter((agent) => normalizeName(agent.full_name).includes(needle));
  }, [agents, query]);

  const selected = new Set(value);
  const allVisibleSelected = visible.length > 0 && visible.every((agent) => selected.has(agent.id));

  const selectionLabel =
    value.length === 1 ? "1 agente seleccionado" : `${value.length} agentes seleccionados`;

  // Seleccionados que la consulta dejó fuera de la lista: pasa al marcar un inactivo y después
  // apagar "incluir inactivos". La selección se respeta —sobrevivir al cambio de filtro es el
  // criterio— pero no puede quedar invisible, así que se avisa en vez de podarla a la callada.
  const hiddenSelectedCount =
    value.length - agents.filter((agent) => selected.has(agent.id)).length;

  function toggleAgent(agentId: string) {
    const next = new Set(value);
    if (next.has(agentId)) {
      next.delete(agentId);
    } else {
      next.add(agentId);
    }
    onChange([...next]);
  }

  /**
   * Marca o desmarca **solo los visibles**, sin tocar lo que el filtro esconde.
   *
   * Que lo oculto sobreviva es la razón por la que el contador cuenta el total y no lo visible: si
   * alguien busca "ana", marca a las tres, y después busca "luis", las tres Anas siguen marcadas y
   * el flujo las va a enviar. Perderlas al escribir en la búsqueda sería la sorpresa.
   */
  function toggleVisible() {
    const next = new Set(value);
    for (const agent of visible) {
      if (allVisibleSelected) {
        next.delete(agent.id);
      } else {
        next.add(agent.id);
      }
    }
    onChange([...next]);
  }

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      {/* Región live siempre montada, y aparte del contador visible, por dos razones: el bloque de
          la lista se desmonta al recargar —al cambiar "incluir inactivos"— y una región que nace
          con contenido no se anuncia de forma fiable; y lleva sólo la cuenta de la selección,
          porque con el conteo de la lista adentro anunciaría en cada tecla de la búsqueda. */}
      <span aria-live="polite" className="sr-only">
        {selectionLabel}
      </span>

      <div className="flex flex-wrap items-center gap-3">
        <Input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar agente por nombre…"
          aria-label="Buscar agente por nombre"
          className="min-w-[200px] flex-1"
        />
        {/* El texto va como hermano del `Switch` y repite su `label`, que es como el chasis arma
            este control (`components/history/AuditFiltersPanel.tsx`): el botón lleva el nombre
            accesible y el `span` lo hace visible. Envolverlo en un `<label>` le daría dos nombres
            distintos al mismo control. */}
        <div className="flex items-center gap-2.5">
          <Switch
            checked={includeInactive}
            label="Incluir agentes inactivos"
            onChange={() => setIncludeInactive((it) => !it)}
          />
          <span className="text-[13px] text-[var(--neutral-700)]">Incluir agentes inactivos</span>
        </div>
      </div>

      {state.status === "loading" && <OpsSkeleton rows={6} label="Cargando agentes…" />}

      {state.status === "error" && <ErrorState message={state.error.message} onRetry={retry} />}

      {state.status === "empty" && (
        <EmptyState message={buildEmptyMessage(campaignId, includeInactive)} />
      )}

      {state.status === "success" && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--divider)] pb-2">
            <button
              type="button"
              onClick={toggleVisible}
              disabled={visible.length === 0}
              className="text-[13px] font-medium text-[var(--accent-700)] hover:underline disabled:opacity-45 disabled:hover:no-underline"
            >
              {allVisibleSelected ? "Quitar los visibles" : "Seleccionar todos los visibles"}
            </button>
            {/* Sin `aria-live` acá: lo anuncia la región de arriba. */}
            <span className="text-[13px] text-[var(--neutral-700)]">
              {selectionLabel} · {visible.length} de {agents.length} en la lista
            </span>
          </div>

          {hiddenSelectedCount > 0 && (
            <p className="text-[12px] text-[var(--neutral-700)]">
              {hiddenSelectedCount === 1
                ? "1 agente seleccionado no aparece con los filtros actuales"
                : `${hiddenSelectedCount} agentes seleccionados no aparecen con los filtros actuales`}
            </p>
          )}

          {visible.length === 0 ? (
            <EmptyState message={`Ningún agente coincide con "${query.trim()}"`} />
          ) : (
            <ul className="flex max-h-[320px] flex-col overflow-y-auto">
              {visible.map((agent) => (
                <li key={agent.id}>
                  <label className="flex cursor-pointer items-center gap-2.5 px-1 py-1.5 text-[13px] text-[var(--text)] hover:bg-[var(--accent-100)]">
                    <input
                      type="checkbox"
                      checked={selected.has(agent.id)}
                      onChange={() => toggleAgent(agent.id)}
                      className="h-3.5 w-3.5 accent-[var(--accent-700)]"
                    />
                    <span className="flex-1">{agent.full_name}</span>
                    {agent.status === "inactive" && (
                      <Badge className="border border-[var(--divider)] text-[var(--neutral-700)]">
                        Inactivo
                      </Badge>
                    )}
                  </label>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
