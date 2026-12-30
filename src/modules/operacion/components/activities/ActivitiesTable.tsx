"use client";

import { useState } from "react";

import { Badge } from "@/components/ui/Badge";
import { Table, Th, TheadRow } from "@/components/ui/Table";

import { opsCellVisual } from "../../theme/cell";
import type { Activity } from "../../types/activity";
import { opsSectionByKey } from "../../utils/sections";
import { ScopedLink } from "../layout/ScopedLink";
import { ActivityChip } from "../shared/ActivityChip";

/**
 * El catálogo de actividades de la campaña, fila por fila (T-023).
 *
 * **No pide nada, no filtra y no ordena**: recibe las filas ya filtradas y ordenadas, y el conteo de
 * agentes ya derivado. El color sale de `opsCellVisual` y `ActivityChip`, los mismos que pintan la
 * grilla y "Mi horario", así que la muestra de esta tabla es exactamente lo que después se ve en la
 * celda —que es el motivo de mostrarla acá y no un cuadradito de color aparte.
 *
 * El selector de color es T-025. El orden configurable (T-026) entra por `onMove` y `onDropOn`: sin
 * esos dos la columna de orden no existe, que es como queda cuando hay filtros puestos o quien mira
 * no puede escribir.
 */
interface ActivitiesTableProps {
  rows: readonly Activity[];
  /** Cuántos agentes activos tienen habilitada cada actividad, por id. El ausente es cero. */
  agentCounts: Record<string, number>;
  /**
   * El conteo todavía viaja: la columna muestra un guion en vez de un cero.
   *
   * Un cero mientras la lectura está en vuelo diría "ningún agente la tiene habilitada", que es una
   * afirmación sobre el maestro que todavía no se puede hacer.
   */
  countsLoading: boolean;
  /** El maestro falló: el conteo no se puede afirmar y la columna lo dice. */
  countsFailed: boolean;
  /** Abre la edición de una actividad (T-024). Sin esto, la fila no ofrece acciones. */
  onEdit?: (activity: Activity) => void;
  /** Pide activar o desactivar una actividad (T-024). Sin esto, la fila no muestra el interruptor. */
  onToggleStatus?: (activity: Activity) => void;
  /**
   * Mueve una actividad `offset` lugares: `-1` arriba, `1` abajo (T-026).
   *
   * Es el mecanismo **principal** y no el de respaldo: funciona con teclado y con lector de
   * pantalla, cosa que el arrastrar nativo no hace por su cuenta. Sin esta propiedad no hay columna
   * de orden, ni siquiera para arrastrar.
   */
  onMove?: (activityId: string, offset: number) => void;
  /** Suelta una actividad en el lugar de otra. Es el arrastrar y soltar, que se suma a `onMove`. */
  onDropOn?: (activityId: string, targetId: string) => void;
  /** Hay un orden guardándose: las asas se bloquean para no encadenar dos envíos. */
  isReordering?: boolean;
}

const AGENTS_PATH = opsSectionByKey("agentes").path;

const MUTED_CELL = "text-[12px] text-[var(--neutral-700)]";
const CELL = "px-3 py-2";

function CoverageBadge({ countsForCoverage }: { countsForCoverage: boolean }) {
  // Operativa es lo normal en un catálogo de actividades, así que lo que se destaca es la que no
  // suma en la cobertura: es el dato que explica por qué una franja llena no levanta el conteo.
  return countsForCoverage ? (
    <span className={MUTED_CELL}>Cuenta</span>
  ) : (
    <Badge className="border border-[var(--divider)] text-[var(--neutral-700)]">No cuenta</Badge>
  );
}

function AgentCountCell({
  activity,
  count,
  countsLoading,
  countsFailed,
}: {
  activity: Activity;
  count: number;
  countsLoading: boolean;
  countsFailed: boolean;
}) {
  if (countsLoading) return <span className={MUTED_CELL}>…</span>;
  if (countsFailed) return <span className={MUTED_CELL}>sin dato</span>;
  // Lleva a la lista ya filtrada: es donde se le habilita o se le quita a alguien.
  return (
    <ScopedLink
      href={`${AGENTS_PATH}?actividad=${encodeURIComponent(activity.id)}`}
      title={`Ver quiénes tienen ${activity.name}`}
      className="tabular-nums text-[var(--accent-700)] underline"
    >
      {count}
    </ScopedLink>
  );
}

/**
 * Las asas de orden de una fila (T-026): subir, bajar y el agarre para arrastrar.
 *
 * Los botones van primero en el DOM a propósito. Son el mecanismo que funciona con teclado y con
 * lector de pantalla —el arrastrar nativo de HTML no es operable sin mouse—, así que el agarre es un
 * agregado para quien apunta, no la única forma de reordenar. Por eso el agarre es `aria-hidden`: lo
 * que anuncia la posibilidad de mover son los dos botones, y leerlo también diría dos veces lo
 * mismo.
 *
 * El nombre accesible lleva la actividad y su posición: una columna de botones que dicen todos
 * "Subir" no se distingue con un lector de pantalla, igual que en la columna de acciones.
 */
function ReorderCell({
  activity,
  isFirst,
  isLast,
  isReordering,
  onMove,
  onDragStateChange,
}: {
  activity: Activity;
  isFirst: boolean;
  isLast: boolean;
  isReordering: boolean;
  onMove: (activityId: string, offset: number) => void;
  onDragStateChange: (id: string | null) => void;
}) {
  return (
    <div className="flex items-center gap-1">
      <div className="flex flex-col">
        <ReorderButton
          label={`Subir ${activity.name}`}
          glyph="▲"
          disabled={isFirst || isReordering}
          onClick={() => onMove(activity.id, -1)}
        />
        <ReorderButton
          label={`Bajar ${activity.name}`}
          glyph="▼"
          disabled={isLast || isReordering}
          onClick={() => onMove(activity.id, 1)}
        />
      </div>

      <span
        aria-hidden="true"
        draggable={!isReordering}
        onDragStart={(event) => {
          event.dataTransfer.setData("text/plain", activity.id);
          event.dataTransfer.effectAllowed = "move";
        }}
        onDragEnd={() => onDragStateChange(null)}
        className={`select-none px-1 text-[13px] leading-none text-[var(--neutral-700)] ${
          isReordering ? "cursor-default opacity-50" : "cursor-grab"
        }`}
        title="Arrastrar para reordenar"
      >
        ⠿
      </span>
    </div>
  );
}

function ReorderButton({
  label,
  glyph,
  disabled,
  onClick,
}: {
  label: string;
  glyph: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="px-1 text-[10px] leading-[1.4] text-[var(--accent-700)] disabled:cursor-not-allowed disabled:text-[var(--neutral-700)] disabled:opacity-40"
    >
      {/* El glifo es decorativo: lo que nombra el botón es su `aria-label`. */}
      <span aria-hidden="true">{glyph}</span>
    </button>
  );
}

export function ActivitiesTable({
  rows,
  agentCounts,
  countsLoading,
  countsFailed,
  onEdit,
  onToggleStatus,
  onMove,
  onDropOn,
  isReordering = false,
}: ActivitiesTableProps) {
  // Sin permiso de escritura la columna entera no existe, en vez de quedar vacía: una columna de
  // encabezado sin celdas debajo promete acciones que no hay (matriz de T-008).
  const hasActions = onEdit !== undefined || onToggleStatus !== undefined;
  const canReorder = onMove !== undefined;
  // Sobre qué fila está parado lo que se arrastra. Es estado de la interacción, no del catálogo: se
  // pinta para que se vea dónde va a caer y se olvida al soltar.
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  return (
    <Table>
      <thead>
        <TheadRow>
          {canReorder && (
            <Th className="w-[72px]">
              <span className="sr-only">Orden</span>
              <span aria-hidden="true">#</span>
            </Th>
          )}
          <Th>Actividad</Th>
          <Th title="Si quien la hace cuenta como agente atendiendo">En la cobertura</Th>
          <Th className="w-[120px] text-right" title="Agentes activos que la tienen habilitada">
            Agentes
          </Th>
          {hasActions && <Th className="w-[220px]">Acciones</Th>}
        </TheadRow>
      </thead>
      <tbody>
        {rows.map((activity, index) => {
          const visual = opsCellVisual({ kind: "activity", color: activity.color });

          return (
            <tr
              key={activity.id}
              className={`border-b border-[var(--divider)] ${
                dragOverId === activity.id ? "bg-[var(--accent-row)]" : ""
              }`}
              {...(canReorder
                ? {
                    onDragOver: (event) => {
                      // Sin esto el navegador no considera la fila un destino válido y nunca
                      // dispara `onDrop`.
                      event.preventDefault();
                      setDragOverId(activity.id);
                    },
                    onDragLeave: () => setDragOverId((id) => (id === activity.id ? null : id)),
                    onDrop: (event) => {
                      event.preventDefault();
                      setDragOverId(null);
                      const draggedId = event.dataTransfer.getData("text/plain");
                      if (draggedId !== "") onDropOn?.(draggedId, activity.id);
                    },
                  }
                : {})}
            >
              {canReorder && (
                <td className={CELL}>
                  <ReorderCell
                    activity={activity}
                    isFirst={index === 0}
                    isLast={index === rows.length - 1}
                    isReordering={isReordering}
                    onMove={onMove}
                    onDragStateChange={setDragOverId}
                  />
                </td>
              )}

              {/* La muestra lleva el nombre: es exactamente lo que después se ve en la grilla. */}
              <td className={CELL}>
                <span className="flex items-center gap-2">
                  <ActivityChip label={activity.name} visual={visual} size="legend" />
                  {activity.color === "" && <span className={MUTED_CELL}>Sin color elegido</span>}
                  {!activity.is_enabled && (
                    <Badge className="border border-[var(--divider)] text-[var(--neutral-700)]">
                      Inactiva
                    </Badge>
                  )}
                </span>
              </td>

              <td className={CELL}>
                <CoverageBadge countsForCoverage={activity.counts_for_coverage} />
              </td>

              <td className={`${CELL} text-right`}>
                <AgentCountCell
                  activity={activity}
                  count={agentCounts[activity.id] ?? 0}
                  countsLoading={countsLoading}
                  countsFailed={countsFailed}
                />
              </td>

              {hasActions && (
                <td className={CELL}>
                  <div className="flex items-center gap-3">
                    {/* El nombre accesible lleva la actividad: una columna de botones que dicen
                        todos "Editar" no se distingue con un lector de pantalla. */}
                    {onEdit !== undefined && (
                      <button
                        type="button"
                        onClick={() => onEdit(activity)}
                        aria-label={`Editar ${activity.name}`}
                        className="text-[13px] font-medium text-[var(--accent-700)] hover:underline"
                      >
                        Editar
                      </button>
                    )}

                    {onToggleStatus !== undefined && (
                      <button
                        type="button"
                        onClick={() => onToggleStatus(activity)}
                        aria-label={`${activity.is_enabled ? "Desactivar" : "Activar"} ${activity.name}`}
                        className="text-[13px] font-medium text-[var(--accent-700)] hover:underline"
                      >
                        {activity.is_enabled ? "Desactivar" : "Activar"}
                      </button>
                    )}
                  </div>
                </td>
              )}
            </tr>
          );
        })}
      </tbody>
    </Table>
  );
}
