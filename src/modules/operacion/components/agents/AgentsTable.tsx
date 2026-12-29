"use client";

import { useId, useState } from "react";

import { Badge } from "@/components/ui/Badge";
import { Switch } from "@/components/ui/Switch";
import { Table, Th, TheadRow } from "@/components/ui/Table";
import { cn } from "@/lib/utils/cn";
import { formatDateTime } from "@/lib/utils/date";

import { ActivityChip, resolveCellLabel } from "../shared/ActivityChip";
import type { Activity } from "../../types/activity";
import type { Agent } from "../../types/agent";
import type { AgentSort, AgentSortColumn, SortDirection } from "../../utils/agentsTable";

/**
 * El maestro de agentes, fila por fila (T-013).
 *
 * **No pide nada ni ordena nada**: recibe la página que le toca pintar, el orden vigente y los
 * catálogos ya resueltos. El orden y el recorte son de `useAgentsTable`, y el color de cada
 * actividad sale de `ActivityChip`, el mismo componente que pinta la grilla y "Mi horario": así una
 * actividad se ve igual en las tres pantallas.
 *
 * Las acciones de la fila son "Ver", que abre el detalle con lo que la lista ya trajo, y —solo para
 * quien tiene permiso de escritura— "Editar" (T-016), "Asignar turno" (T-036) y el interruptor de
 * estado (T-017). Ninguna de las tres **cambia nada por sí sola**: avisan hacia arriba y el modal es
 * de la vista, porque inactivar a alguien o asignarle una jornada se nota en la programación y no en
 * esta tabla.
 */
interface AgentsTableProps {
  /** La página visible, ya ordenada. */
  rows: readonly Agent[];
  sort: AgentSort;
  onToggleSort: (column: AgentSortColumn) => void;
  /** El nombre de la campaña elegida: la columna es la misma para todas las filas de esta vista. */
  campaignName: string;
  /** El catálogo de la campaña, para resolver las actividades habilitadas a nombre y color. */
  activities: readonly Activity[];
  /** Mientras el catálogo viaja, las actividades se cuentan en vez de mostrar su id crudo. */
  activitiesLoading: boolean;
  /** Abre la edición de un agente (T-016). Sin esto, la fila solo ofrece "Ver". */
  onEdit?: (agent: Agent) => void;
  /** Pide activar o inactivar un agente (T-017). Sin esto, la fila no muestra el interruptor. */
  onToggleStatus?: (agent: Agent) => void;
  /**
   * Abre la asignación de turno de un agente (T-036). Sin esto, la fila no ofrece la acción.
   *
   * Solo aparece en las filas de los agentes **activos**: `POST /asignaciones-turno` saltea al
   * inactivo con su motivo (`_resolve_active_agent` en el backend), así que ofrecerlo ahí sería
   * ofrecer un envío que ya se sabe que no va a asignar nada.
   */
  onAssignShift?: (agent: Agent) => void;
}

// Cuántos chips entran en la celda antes de resumir el resto. Tres porque la fila tiene que seguir
// midiendo una línea: un agente con ocho actividades habilitadas haría una fila de tres renglones y
// la tabla deja de leerse. Las ocho están en el detalle de la fila.
const VISIBLE_ACTIVITY_CHIPS = 3;

// Las siete columnas, para el `colSpan` de la fila de detalle.
const COLUMN_COUNT = 7;

const ARIA_SORT: Record<SortDirection, "ascending" | "descending"> = {
  asc: "ascending",
  desc: "descending",
};

// El glifo del sentido es decorativo: lo que anuncia el orden al lector de pantalla es el
// `aria-sort` de la cabecera, que es el atributo que existe para eso.
const SORT_GLYPH: Record<SortDirection, string> = { asc: "↑", desc: "↓" };

const MUTED_CELL = "text-[12px] text-[var(--neutral-700)]";

interface SortableThProps {
  column: AgentSortColumn;
  label: string;
  sort: AgentSort;
  onToggle: (column: AgentSortColumn) => void;
  /** Hacia dónde se pega el rótulo, para que acompañe al contenido de la columna. */
  align?: "left" | "right";
  className?: string;
}

function SortableTh({ column, label, sort, onToggle, align = "left", className }: SortableThProps) {
  const active = sort.column === column;

  return (
    <Th aria-sort={active ? ARIA_SORT[sort.direction] : "none"} className={className}>
      <button
        type="button"
        onClick={() => onToggle(column)}
        className={cn(
          "flex w-full items-center gap-1 uppercase tracking-[.08em] hover:text-[var(--accent-700)]",
          align === "right" && "justify-end",
        )}
      >
        {label}
        <span aria-hidden="true" className={active ? undefined : "opacity-40"}>
          {active ? SORT_GLYPH[sort.direction] : "↕"}
        </span>
      </button>
    </Th>
  );
}

interface ActivityChipsProps {
  activityIds: readonly string[];
  activities: readonly Activity[];
  /** Cuántos chips se pintan antes de resumir, o `null` para todos (el detalle de la fila). */
  limit: number | null;
}

function ActivityChips({ activityIds, activities, limit }: ActivityChipsProps) {
  const shown = limit === null ? activityIds : activityIds.slice(0, limit);
  const hidden = activityIds.length - shown.length;

  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {shown.map((activityId) => {
        // `resolveCellLabel` es el mismo resolutor de la grilla: si el catálogo todavía no trae la
        // actividad, cae en el id con el respaldo neutro en vez de romper la fila.
        const label = resolveCellLabel({ kind: "activity", activity_id: activityId }, activities, []);
        return (
          <ActivityChip key={activityId} label={label.name} visual={label.visual} size="row" />
        );
      })}
      {hidden > 0 && <span className={MUTED_CELL}>+{hidden}</span>}
    </span>
  );
}

interface AgentRowProps {
  agent: Agent;
  campaignName: string;
  activities: readonly Activity[];
  activitiesLoading: boolean;
  isExpanded: boolean;
  onToggleDetail: () => void;
  /** Abre la edición de este agente, o `undefined` para quien solo consulta. */
  onEdit: ((agent: Agent) => void) | undefined;
  /** Pide cambiarle el estado, o `undefined` para quien solo consulta. */
  onToggleStatus: ((agent: Agent) => void) | undefined;
  /** Abre la asignación de turno, o `undefined` para quien solo consulta. */
  onAssignShift: ((agent: Agent) => void) | undefined;
}

function AgentRow({
  agent,
  campaignName,
  activities,
  activitiesLoading,
  onEdit,
  onToggleStatus,
  onAssignShift,
  isExpanded,
  onToggleDetail,
}: AgentRowProps) {
  const detailId = useId();

  return (
    <>
      <tr className={cn("border-b border-[rgba(29,31,32,.12)]", isExpanded && "bg-[var(--accent-100)]")}>
        <td className="px-3 py-2 align-top font-medium">{agent.full_name}</td>

        <td className="px-3 py-2 align-top">{campaignName}</td>

        <td className="px-3 py-2 align-top">
          {agent.status === "active" ? (
            <Badge className="border border-[var(--accent)] text-[var(--accent-700)]">Activo</Badge>
          ) : (
            <Badge className="border border-[var(--divider)] text-[var(--neutral-700)]">
              Inactivo
            </Badge>
          )}
        </td>

        <td className="px-3 py-2 align-top">
          {agent.allowed_activity_ids.length === 0 ? (
            // Un agente sin actividades habilitadas no se puede programar en nada (brief §4): es
            // un dato que falta, no una celda vacía.
            <span className={MUTED_CELL}>Ninguna</span>
          ) : // Sin catálogo no hay nombre ni color que mostrar: `resolveCellLabel` caería en el id
          // crudo de cada actividad, que en una tabla de personas no le dice nada a nadie. Se
          // cuentan, que es lo único cierto hasta que el catálogo llegue. Da igual por qué no
          // está —en viaje, vacío o fallado—: para la celda las tres son lo mismo, y del fallo
          // rinde cuentas la vista, que es la que tiene el reintento.
          activitiesLoading || activities.length === 0 ? (
            <span className={MUTED_CELL}>
              {agent.allowed_activity_ids.length === 1
                ? "1 actividad"
                : `${agent.allowed_activity_ids.length} actividades`}
            </span>
          ) : (
            <ActivityChips
              activityIds={agent.allowed_activity_ids}
              activities={activities}
              limit={VISIBLE_ACTIVITY_CHIPS}
            />
          )}
        </td>

        <td className="px-3 py-2 text-right align-top tabular-nums">
          {agent.weekly_contracted_hours.toFixed(1)}
        </td>

        <td className="px-3 py-2 align-top">
          {agent.user_id === null ? (
            // C-06 sigue abierta y el alta no puede exigir el usuario, así que la columna vacía es
            // un estado previsto del maestro y se nombra en vez de dejarse en blanco.
            <span className={MUTED_CELL}>Sin acceso al portal</span>
          ) : (
            agent.user_id
          )}
        </td>

        <td className="px-3 py-2 text-right align-top">
          {/* El nombre accesible lleva al agente: con una columna entera de botones "Ver", el
              lector de pantalla los anuncia todos igual y no se sabe cuál se está pulsando. El
              rótulo visible va primero dentro del `aria-label` para que el control siga
              respondiendo a "Ver" por voz. */}
          <div className="flex flex-wrap items-center justify-end gap-3">
            <button
              type="button"
              onClick={onToggleDetail}
              aria-expanded={isExpanded}
              aria-controls={detailId}
              aria-label={`${isExpanded ? "Ocultar" : "Ver"} detalle de ${agent.full_name}`}
              className="text-[13px] font-medium text-[var(--accent-700)] hover:underline"
            >
              {isExpanded ? "Ocultar" : "Ver"}
            </button>

            {/* Solo para quien edita: sin permiso de escritura la acción no existe, igual que no
                existe el endpoint que le contestaría (matriz de T-008). El nombre accesible lleva
                al agente por lo mismo que "Ver": una columna de botones iguales no se distingue. */}
            {onEdit !== undefined && (
              <button
                type="button"
                onClick={() => onEdit(agent)}
                aria-label={`Editar ${agent.full_name}`}
                className="text-[13px] font-medium text-[var(--accent-700)] hover:underline"
              >
                Editar
              </button>
            )}

            {/* Solo para quien edita y solo en los agentes activos: al inactivo el lote lo saltea
                entero, así que la acción no tendría nada que asignar (ver `onAssignShift`). El
                rótulo visible abre el nombre accesible por lo mismo que "Ver" y "Editar". */}
            {onAssignShift !== undefined && agent.status === "active" && (
              <button
                type="button"
                onClick={() => onAssignShift(agent)}
                aria-label={`Asignar turno a ${agent.full_name}`}
                className="text-[13px] font-medium text-[var(--accent-700)] hover:underline"
              >
                Asignar turno
              </button>
            )}

            {/* El interruptor lleva el estado en `aria-checked`, así que su nombre accesible nombra
                al agente y no la acción: el lector anuncia "Estado de Ana Restrepo, interruptor,
                activado", que es lo que hace falta para saber cuál se está por cambiar. */}
            {onToggleStatus !== undefined && (
              <Switch
                checked={agent.status === "active"}
                label={`Estado de ${agent.full_name}`}
                onChange={() => onToggleStatus(agent)}
              />
            )}
          </div>
        </td>
      </tr>

      {/* La fila de detalle se monta solo abierta: `aria-controls` puede apuntar a un nodo que no
          está, y mantenerla montada y escondida metería sus celdas en la navegación de la tabla. */}
      {isExpanded && (
        <tr id={detailId} className="border-b border-[rgba(29,31,32,.12)] bg-[var(--accent-100)]">
          <td colSpan={COLUMN_COUNT} className="px-3 pb-4 pt-1">
            <dl className="flex flex-col gap-2 text-[13px]">
              <div className="flex flex-wrap items-baseline gap-2">
                <dt className={MUTED_CELL}>Actividades habilitadas</dt>
                <dd>
                  {agent.allowed_activity_ids.length === 0 ? (
                    <span className={MUTED_CELL}>Ninguna</span>
                  ) : (
                    <ActivityChips
                      activityIds={agent.allowed_activity_ids}
                      activities={activities}
                      limit={null}
                    />
                  )}
                </dd>
              </div>

              <div className="flex flex-wrap items-baseline gap-2">
                <dt className={MUTED_CELL}>Horas semanales contratadas</dt>
                <dd className="tabular-nums">{agent.weekly_contracted_hours.toFixed(1)}</dd>
              </div>

              <div className="flex flex-wrap items-baseline gap-2">
                <dt className={MUTED_CELL}>Identificador de usuario</dt>
                <dd>{agent.user_id ?? "Sin acceso al portal"}</dd>
              </div>

              <div className="flex flex-wrap items-baseline gap-2">
                <dt className={MUTED_CELL}>Creado</dt>
                <dd>{formatDateTime(agent.created_at)}</dd>
              </div>

              <div className="flex flex-wrap items-baseline gap-2">
                <dt className={MUTED_CELL}>Última modificación</dt>
                <dd>
                  {agent.updated_at === null ? (
                    <span className={MUTED_CELL}>Sin cambios desde el alta</span>
                  ) : (
                    formatDateTime(agent.updated_at)
                  )}
                </dd>
              </div>
            </dl>
          </td>
        </tr>
      )}
    </>
  );
}

export function AgentsTable({
  rows,
  sort,
  onToggleSort,
  campaignName,
  activities,
  activitiesLoading,
  onEdit,
  onToggleStatus,
  onAssignShift,
}: AgentsTableProps) {
  // Un detalle abierto por vez: dos filas expandidas en una tabla de siete columnas dejan de
  // poderse comparar, que es para lo que se abre el detalle.
  const [expandedId, setExpandedId] = useState<string | null>(null);

  return (
    <Table>
      <thead>
        <TheadRow>
          <SortableTh column="full_name" label="Nombre" sort={sort} onToggle={onToggleSort} />
          {/* La campaña no se ordena: es la misma en todas las filas mientras la vista muestre una
              campaña por vez (el contexto de campaña activa es T-022). */}
          <Th className="w-[180px]">Campaña</Th>
          <SortableTh
            column="status"
            label="Estado"
            sort={sort}
            onToggle={onToggleSort}
            className="w-[120px]"
          />
          <SortableTh
            column="activities"
            label="Actividades habilitadas"
            sort={sort}
            onToggle={onToggleSort}
          />
          <SortableTh
            column="weekly_contracted_hours"
            label="Horas"
            sort={sort}
            onToggle={onToggleSort}
            align="right"
            className="w-[110px]"
          />
          <SortableTh column="user_id" label="Usuario" sort={sort} onToggle={onToggleSort} />
          <Th className="w-[280px] text-right">Acciones</Th>
        </TheadRow>
      </thead>
      <tbody>
        {rows.map((agent) => (
          <AgentRow
            key={agent.id}
            agent={agent}
            campaignName={campaignName}
            activities={activities}
            activitiesLoading={activitiesLoading}
            isExpanded={expandedId === agent.id}
            onToggleDetail={() => setExpandedId((current) => (current === agent.id ? null : agent.id))}
            onEdit={onEdit}
            onToggleStatus={onToggleStatus}
            onAssignShift={onAssignShift}
          />
        ))}
      </tbody>
    </Table>
  );
}
