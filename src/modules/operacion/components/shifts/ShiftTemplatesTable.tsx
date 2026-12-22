"use client";

import { Badge } from "@/components/ui/Badge";
import { Table, Th, TheadRow } from "@/components/ui/Table";
import { WEEKDAY_LABELS } from "@/lib/utils/constants";

import type { ShiftTemplate } from "../../types/shift";
import {
  formatShiftDuration,
  formatShiftWeekdayInitials,
  shiftTemplateDurationMinutes,
  shiftWeekdaysInOrder,
} from "../../utils/shiftTemplatesFilters";

/**
 * La biblioteca de turnos, fila por fila (T-031).
 *
 * **No pide nada, no filtra y no ordena**: recibe las filas como las va a pintar.
 *
 * **La duración no es un campo, es una resta**: sale de `start` y `end` en el cliente, porque
 * guardarla junto a su origen serían dos fuentes de verdad (`types/shift.ts`).
 *
 * **No hay columna de "cuántos agentes lo usan"**, y no es un olvido. El contrato no trae el conteo,
 * y a diferencia de las actividades —donde sale de cruzar `allowed_activity_ids`, que es una
 * relación realmente guardada— el turno asignado se guarda por agente-día con horas literales, sin
 * referencia a la plantilla. Contarlo por coincidencia de horario sería una inferencia, no un dato:
 * el ítem del desglose de T-031 necesita primero ese campo en `ShiftTemplateOut`.
 *
 * **Tampoco hay columna de campaña**: la plantilla no tiene `campaign_id` y vale para todas.
 */
interface ShiftTemplatesTableProps {
  rows: readonly ShiftTemplate[];
  /** Pide sacar de circulación una plantilla, o reponerla. Sin esto, la fila no ofrece acciones. */
  onToggleStatus?: (template: ShiftTemplate) => void;
}

const MUTED_CELL = "text-[12px] text-[var(--neutral-700)]";
const CELL = "px-3 py-2";

function StatusBadge({ isEnabled }: { isEnabled: boolean }) {
  return isEnabled ? (
    <Badge className="border border-[var(--accent)] text-[var(--accent-700)]">Activo</Badge>
  ) : (
    <Badge className="border border-[var(--divider)] text-[var(--neutral-700)]">Inactivo</Badge>
  );
}

/**
 * La duración de la jornada, o un guion cuando no se puede derivar.
 *
 * El guion es para la salida que no es posterior a la entrada: el backend lo impide al crear, pero
 * el esquema de la respuesta no lo revalida, y una resta con signo ahí mostraría una jornada
 * negativa como si fuera un dato.
 */
function DurationCell({ template }: { template: ShiftTemplate }) {
  const minutes = shiftTemplateDurationMinutes(template);

  if (minutes === null) {
    return (
      <span className={MUTED_CELL} title="La salida no es posterior a la entrada">
        —
      </span>
    );
  }

  return <span>{formatShiftDuration(minutes)}</span>;
}

export function ShiftTemplatesTable({ rows, onToggleStatus }: ShiftTemplatesTableProps) {
  // Sin permiso de escritura la columna entera no existe, en vez de quedar vacía: una columna de
  // encabezado sin celdas debajo promete acciones que no hay (matriz de T-008).
  const hasActions = onToggleStatus !== undefined;

  return (
    <Table>
      <thead>
        <TheadRow>
          <Th>Turno</Th>
          <Th>Entrada</Th>
          <Th>Salida</Th>
          <Th>Duración</Th>
          <Th>Días de programación</Th>
          <Th>Disponibilidad</Th>
          {hasActions && <Th>Acciones</Th>}
        </TheadRow>
      </thead>
      <tbody>
        {rows.map((template) => (
          <tr key={template.id} className="border-b border-[var(--divider)]">
            <td className={`${CELL} font-medium`}>{template.name}</td>

            {/* Entrada y salida en columnas propias y no como "07:00–15:00": así se pueden comparar
                de arriba abajo, que es lo que se hace al elegir un turno para asignar. */}
            <td className={CELL}>{template.start}</td>
            <td className={CELL}>{template.end}</td>

            <td className={CELL}>
              <DurationCell template={template} />
            </td>

            {/* Las iniciales entran en una columna angosta; el nombre completo va en el `title`,
                que es donde una "M" sola no alcanza para saber si es martes o miércoles. */}
            <td className={CELL}>
              <span
                title={shiftWeekdaysInOrder(template.weekdays)
                  .map((day) => WEEKDAY_LABELS[day])
                  .join(", ")}
              >
                {formatShiftWeekdayInitials(template.weekdays)}
              </span>
            </td>

            <td className={CELL}>
              <StatusBadge isEnabled={template.is_enabled} />
            </td>

            {hasActions && (
              <td className={CELL}>
                {/* El nombre accesible lleva el turno: una columna de botones que dicen todos
                    "Desactivar" no se distingue con un lector de pantalla. */}
                <button
                  type="button"
                  onClick={() => onToggleStatus(template)}
                  aria-label={`${template.is_enabled ? "Desactivar" : "Activar"} ${template.name}`}
                  className="text-[13px] font-medium text-[var(--accent-700)] hover:underline"
                >
                  {template.is_enabled ? "Desactivar" : "Activar"}
                </button>
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </Table>
  );
}
