"use client";

import { Badge } from "@/components/ui/Badge";
import { Table, Th, TheadRow } from "@/components/ui/Table";

import { opsCellVisual } from "../../theme/cell";
import type { Activity } from "../../types/activity";
import { ActivityChip } from "../shared/ActivityChip";

/**
 * El catálogo de actividades de la campaña, fila por fila (T-023).
 *
 * **No pide nada, no filtra y no ordena**: recibe las filas ya filtradas y ordenadas, y el conteo de
 * agentes ya derivado. El color sale de `opsCellVisual` y `ActivityChip`, los mismos que pintan la
 * grilla y "Mi horario", así que la muestra de esta tabla es exactamente lo que después se ve en la
 * celda —que es el motivo de mostrarla acá y no un cuadradito de color aparte.
 *
 * El selector de color es T-025 y el orden configurable T-026.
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
}

const MUTED_CELL = "text-[12px] text-[var(--neutral-700)]";
const CELL = "px-3 py-2";

function CoverageBadge({ countsForCoverage }: { countsForCoverage: boolean }) {
  // Operativa es lo normal en un catálogo de actividades, así que lo que se destaca es la que no
  // suma en la cobertura: es el dato que explica por qué una franja llena no levanta el conteo.
  return countsForCoverage ? (
    <span className={MUTED_CELL}>Operativa</span>
  ) : (
    <Badge className="border border-[var(--divider)] text-[var(--neutral-700)]">No operativa</Badge>
  );
}

function StatusBadge({ isEnabled }: { isEnabled: boolean }) {
  return isEnabled ? (
    <Badge className="border border-[var(--accent)] text-[var(--accent-700)]">Activa</Badge>
  ) : (
    <Badge className="border border-[var(--divider)] text-[var(--neutral-700)]">Inactiva</Badge>
  );
}

function AgentCountCell({
  count,
  countsLoading,
  countsFailed,
}: {
  count: number;
  countsLoading: boolean;
  countsFailed: boolean;
}) {
  if (countsLoading) return <span className={MUTED_CELL}>…</span>;
  if (countsFailed) return <span className={MUTED_CELL}>sin dato</span>;
  return <span className="tabular-nums">{count}</span>;
}

export function ActivitiesTable({
  rows,
  agentCounts,
  countsLoading,
  countsFailed,
  onEdit,
  onToggleStatus,
}: ActivitiesTableProps) {
  // Sin permiso de escritura la columna entera no existe, en vez de quedar vacía: una columna de
  // encabezado sin celdas debajo promete acciones que no hay (matriz de T-008).
  const hasActions = onEdit !== undefined || onToggleStatus !== undefined;

  return (
    <Table>
      <thead>
        <TheadRow>
          <Th>Actividad</Th>
          <Th>Color</Th>
          <Th>Cobertura</Th>
          <Th className="text-right">Agentes activos</Th>
          <Th>Estado</Th>
          {hasActions && <Th>Acciones</Th>}
        </TheadRow>
      </thead>
      <tbody>
        {rows.map((activity) => {
          const visual = opsCellVisual({ kind: "activity", color: activity.color });

          return (
            <tr key={activity.id} className="border-b border-[var(--divider)]">
              <td className={`${CELL} font-medium`}>{activity.name}</td>

              <td className={CELL}>
                <div className="flex items-center gap-2">
                  <ActivityChip label={activity.name} visual={visual} size="legend" />
                  {/* El hex se muestra tal como viene del backend. Vacío es un dato real: los
                      documentos guardados antes de que el backend validara el formato se leen con
                      `color: ""`, y ahí la muestra usa el respaldo neutro de la capa de color. */}
                  <span className={MUTED_CELL}>
                    {activity.color === "" ? "sin color configurado" : activity.color}
                  </span>
                </div>
              </td>

              <td className={CELL}>
                <CoverageBadge countsForCoverage={activity.counts_for_coverage} />
              </td>

              <td className={`${CELL} text-right`}>
                <AgentCountCell
                  count={agentCounts[activity.id] ?? 0}
                  countsLoading={countsLoading}
                  countsFailed={countsFailed}
                />
              </td>

              <td className={CELL}>
                <StatusBadge isEnabled={activity.is_enabled} />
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
