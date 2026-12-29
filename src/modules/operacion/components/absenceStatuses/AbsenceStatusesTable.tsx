"use client";

import { Badge } from "@/components/ui/Badge";
import { Table, Th, TheadRow } from "@/components/ui/Table";

import type { AbsenceStatus } from "../../types/absenceStatus";

/**
 * El catálogo de estados de programación no operativos, fila por fila (T-027).
 *
 * **No pide nada, no filtra y no ordena**: recibe las filas como las va a pintar.
 *
 * **No hay columna de color.** `AbsenceStatus` no declara `color` ni en el contrato del módulo ni en
 * el backend, y en la grilla todos los estados se pintan con un único neutro (`CELL_ABSENCE_BG`).
 * El ítem del desglose de T-027 que pide color propio necesita primero ese campo.
 *
 * **Tampoco hay columna de cobertura**, y no es un olvido: el valor sería el mismo en todas las
 * filas, porque ningún estado de ausencia suma nunca. Lo dice la cabecera del panel una vez, que es
 * donde un dato constante informa en vez de repetirse.
 */
interface AbsenceStatusesTableProps {
  rows: readonly AbsenceStatus[];
  /** Abre la edición de un estado. Sin esto, la fila no ofrece acciones. */
  onEdit?: (status: AbsenceStatus) => void;
  /** Pide activar o desactivar un estado. Sin esto, la fila no muestra el interruptor. */
  onToggleStatus?: (status: AbsenceStatus) => void;
}

const MUTED_CELL = "text-[12px] text-[var(--neutral-700)]";
const CELL = "px-3 py-2";

function ShiftBadge({ blocksShifts }: { blocksShifts: boolean }) {
  // Lo normal es el ausentismo que convive con la jornada —un break, un almuerzo—, así que lo que se
  // destaca es el que la bloquea entera: es el dato que explica por qué a ese agente no se le puede
  // asignar turno ese día.
  return blocksShifts ? (
    <Badge className="border border-[var(--divider)] text-[var(--neutral-700)]">
      Bloquea el turno
    </Badge>
  ) : (
    <span className={MUTED_CELL}>Convive con el turno</span>
  );
}

function StatusBadge({ isEnabled }: { isEnabled: boolean }) {
  return isEnabled ? (
    <Badge className="border border-[var(--accent)] text-[var(--accent-700)]">Activo</Badge>
  ) : (
    <Badge className="border border-[var(--divider)] text-[var(--neutral-700)]">Inactivo</Badge>
  );
}

export function AbsenceStatusesTable({
  rows,
  onEdit,
  onToggleStatus,
}: AbsenceStatusesTableProps) {
  // Sin permiso de escritura la columna entera no existe, en vez de quedar vacía: una columna de
  // encabezado sin celdas debajo promete acciones que no hay (matriz de T-008).
  const hasActions = onEdit !== undefined || onToggleStatus !== undefined;

  return (
    <Table>
      <thead>
        <TheadRow>
          <Th>Estado</Th>
          <Th>Asignación de turnos</Th>
          <Th>Disponibilidad</Th>
          {hasActions && <Th>Acciones</Th>}
        </TheadRow>
      </thead>
      <tbody>
        {rows.map((status) => (
          <tr key={status.id} className="border-b border-[var(--divider)]">
            <td className={`${CELL} font-medium`}>{status.name}</td>

            <td className={CELL}>
              <ShiftBadge blocksShifts={status.blocks_shifts} />
            </td>

            <td className={CELL}>
              <StatusBadge isEnabled={status.is_enabled} />
            </td>

            {hasActions && (
              <td className={CELL}>
                <div className="flex items-center gap-3">
                  {/* El nombre accesible lleva el estado: una columna de botones que dicen todos
                      "Editar" no se distingue con un lector de pantalla. */}
                  {onEdit !== undefined && (
                    <button
                      type="button"
                      onClick={() => onEdit(status)}
                      aria-label={`Editar ${status.name}`}
                      className="text-[13px] font-medium text-[var(--accent-700)] hover:underline"
                    >
                      Editar
                    </button>
                  )}

                  {onToggleStatus !== undefined && (
                    <button
                      type="button"
                      onClick={() => onToggleStatus(status)}
                      aria-label={`${status.is_enabled ? "Desactivar" : "Activar"} ${status.name}`}
                      className="text-[13px] font-medium text-[var(--accent-700)] hover:underline"
                    >
                      {status.is_enabled ? "Desactivar" : "Activar"}
                    </button>
                  )}
                </div>
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </Table>
  );
}
