"use client";

import { Badge } from "@/components/ui/Badge";
import { cn } from "@/lib/utils/cn";
import { formatDateTime } from "@/lib/utils/date";

import { opsCellVisual } from "../../theme/cell";
import type { Activity } from "../../types/activity";
import type { Agent } from "../../types/agent";
import type { AgentSort, AgentSortColumn, SortDirection } from "../../utils/agentsTable";

/**
 * El maestro de agentes: una fila por agente y una columna por actividad de la campaña (T-013).
 *
 * **Las actividades son columnas y no etiquetas** porque la pregunta con la que se llega es quién puede
 * hacer qué: así se compara de arriba abajo y se habilita con un clic, sin abrir el formulario.
 *
 * **Se desplaza por dentro**, con los nombres y el encabezado quietos. No hay páginas: buscar a alguien
 * en la tercera era un paso de más.
 *
 * **No pide ni escribe nada**: avisa qué se tocó.
 */
interface AgentsTableProps {
  /** Ya filtradas y ordenadas. */
  rows: readonly Agent[];
  sort: AgentSort;
  onToggleSort: (column: AgentSortColumn) => void;
  /** Las actividades en circulación de la campaña, en su orden. */
  activities: readonly Activity[];
  idsOf: (agent: Agent) => readonly string[];
  /** Cuántos de los que se ven tienen cada actividad. */
  countByActivity: Readonly<Record<string, number>>;
  /** La actividad por la que se está filtrando, o `null`. */
  activityId: string | null;
  onOpenActivity: (activity: Activity, anchor: DOMRect) => void;
  /** Habilitar o quitar una actividad. Sin esto la tabla es de solo consulta. */
  onToggleActivity?: (agent: Agent, activity: Activity) => void;
  onEdit?: (agent: Agent) => void;
  onOpenActions?: (agent: Agent, anchor: DOMRect) => void;
}

const CELL = "border-b border-r border-[var(--divider)]";
const HEAD = cn(
  CELL,
  "sticky top-0 h-[46px] bg-[var(--accent-800)] text-[12px] font-semibold text-[var(--bg)]",
);
const AGENT_WIDTH = 230;
const HOURS_WIDTH = 84;
const PORTAL_WIDTH = 70;
const MIN_ACTIVITY_WIDTH = 76;

const ARIA_SORT: Record<SortDirection, "ascending" | "descending"> = {
  asc: "ascending",
  desc: "descending",
};
const SORT_GLYPH: Record<SortDirection, string> = { asc: "↑", desc: "↓" };

interface SortableThProps {
  column: AgentSortColumn;
  label: string;
  title?: string;
  sort: AgentSort;
  onToggle: (column: AgentSortColumn) => void;
  className?: string;
}

function SortableTh({ column, label, title, sort, onToggle, className }: SortableThProps) {
  const isActive = sort.column === column;
  return (
    <th
      scope="col"
      aria-sort={isActive ? ARIA_SORT[sort.direction] : "none"}
      className={cn(HEAD, className)}
    >
      <button
        type="button"
        title={title ?? "Ordenar"}
        onClick={() => onToggle(column)}
        className="h-full w-full px-2 text-left hover:underline"
      >
        {label}
        {/* Decorativo: el orden lo anuncia el `aria-sort`. */}
        {isActive && <span aria-hidden="true"> {SORT_GLYPH[sort.direction]}</span>}
      </button>
    </th>
  );
}

/** Cuándo se dio de alta y cuándo se tocó por última vez. */
function auditTitle(agent: Agent): string {
  const created = `Alta: ${formatDateTime(agent.created_at)}`;
  return agent.updated_at === null
    ? created
    : `${created} · Última modificación: ${formatDateTime(agent.updated_at)}`;
}

export function AgentsTable({
  rows,
  sort,
  onToggleSort,
  activities,
  idsOf,
  countByActivity,
  activityId,
  onOpenActivity,
  onToggleActivity,
  onEdit,
  onOpenActions,
}: AgentsTableProps) {
  const visuals = new Map(
    activities.map((activity) => [
      activity.id,
      opsCellVisual({ kind: "activity", color: activity.color }).style,
    ]),
  );

  return (
    <div
      role="region"
      aria-label="Agentes"
      tabIndex={0}
      className="relative isolate min-h-[180px] overflow-auto border-l border-t border-[var(--divider)]"
    >
      <table
        className="w-full table-fixed border-separate border-spacing-0 text-left"
        style={{
          minWidth:
            AGENT_WIDTH + MIN_ACTIVITY_WIDTH * activities.length + HOURS_WIDTH + PORTAL_WIDTH,
        }}
      >
        <colgroup>
          <col style={{ width: AGENT_WIDTH }} />
          {activities.map((activity) => (
            <col key={activity.id} />
          ))}
          <col style={{ width: HOURS_WIDTH }} />
          <col style={{ width: PORTAL_WIDTH }} />
        </colgroup>
        <thead>
          <tr>
            <SortableTh
              column="full_name"
              label="Agente"
              sort={sort}
              onToggle={onToggleSort}
              className="left-0 z-30"
            />
            {activities.map((activity) => (
              <th key={activity.id} scope="col" className={cn(HEAD, "z-20")}>
                <button
                  type="button"
                  title={activity.name}
                  onClick={(event) =>
                    onOpenActivity(activity, event.currentTarget.getBoundingClientRect())
                  }
                  className={cn(
                    "h-full w-full px-1.5 text-left text-[11px] leading-tight hover:underline",
                    activityId === activity.id && "bg-[var(--accent)]",
                  )}
                >
                  <span className="line-clamp-2">{activity.name}</span>
                  <span className="block font-normal tabular-nums">
                    {countByActivity[activity.id] ?? 0} <span aria-hidden="true">▾</span>
                  </span>
                </button>
              </th>
            ))}
            <SortableTh
              column="weekly_contracted_hours"
              label="Contrato"
              title="Horas contratadas por semana. Ordenar"
              sort={sort}
              onToggle={onToggleSort}
              className="z-20"
            />
            <SortableTh
              column="user_id"
              label="Portal"
              title="Si puede entrar a ver su horario. Ordenar"
              sort={sort}
              onToggle={onToggleSort}
              className="z-20"
            />
          </tr>
        </thead>
        <tbody>
          {rows.map((agent) => {
            const allowed = new Set(idsOf(agent));
            return (
              <tr key={agent.id}>
                <th
                  scope="row"
                  className={cn(
                    CELL,
                    "sticky left-0 z-10 bg-[var(--bg)] px-2 text-[13px] font-medium",
                  )}
                >
                  <span className="flex items-center gap-1.5">
                    {onEdit === undefined ? (
                      <span title={auditTitle(agent)} className="flex-1 truncate">
                        {agent.full_name}
                      </span>
                    ) : (
                      <button
                        type="button"
                        title={`Editar · ${auditTitle(agent)}`}
                        aria-label={`Editar a ${agent.full_name}`}
                        onClick={() => onEdit(agent)}
                        className="min-w-0 flex-1 truncate text-left hover:underline"
                      >
                        {agent.full_name}
                      </button>
                    )}
                    {agent.status === "inactive" && (
                      <Badge className="border border-[var(--divider)] text-[var(--neutral-700)]">
                        Inactivo
                      </Badge>
                    )}
                    {onOpenActions !== undefined && (
                      <button
                        type="button"
                        aria-label={`Acciones de ${agent.full_name}`}
                        onClick={(event) =>
                          onOpenActions(agent, event.currentTarget.getBoundingClientRect())
                        }
                        className="-mr-1 h-[22px] w-[20px] shrink-0 text-[var(--accent-700)] hover:bg-[var(--accent-100)]"
                      >
                        ⋮
                      </button>
                    )}
                  </span>
                </th>
                {activities.map((activity) => {
                  const isAllowed = allowed.has(activity.id);
                  const content = isAllowed && (
                    <span
                      aria-hidden="true"
                      style={visuals.get(activity.id)}
                      className="flex h-full w-full items-center justify-center bg-[var(--ops-cell-bg)] text-[12px] text-[var(--ops-cell-fg)]"
                    >
                      ✓
                    </span>
                  );
                  return (
                    <td key={activity.id} className={cn(CELL, "h-[30px] p-0")}>
                      {onToggleActivity === undefined ? (
                        <>
                          {content}
                          <span className="sr-only">{isAllowed ? "Habilitada" : "No"}</span>
                        </>
                      ) : (
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={isAllowed}
                          aria-label={`${activity.name} para ${agent.full_name}`}
                          onClick={() => onToggleActivity(agent, activity)}
                          className="h-full w-full hover:bg-[var(--accent-100)] hover:brightness-95"
                        >
                          {content}
                        </button>
                      )}
                    </td>
                  );
                })}
                <td className={cn(CELL, "px-2 text-right text-[13px] tabular-nums")}>
                  {agent.weekly_contracted_hours.toFixed(1)}
                </td>
                <td
                  title={agent.user_id === null ? "Sin acceso al portal" : agent.user_id}
                  className={cn(CELL, "px-2 text-[12px] text-[var(--neutral-700)]")}
                >
                  {agent.user_id === null ? "No" : "Sí"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
