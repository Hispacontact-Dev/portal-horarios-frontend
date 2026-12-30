"use client";

import { useState } from "react";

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
import { FloatingMenu, type FloatingMenuItem } from "../shared/FloatingMenu";

/**
 * La biblioteca de turnos, fila por fila (T-031).
 *
 * **No pide nada, no filtra y no ordena**: recibe las filas como las va a pintar.
 *
 * **La duración no es un campo, es una resta**: sale de `start` y `end` en el cliente, porque
 * guardarla junto a su origen serían dos fuentes de verdad (`types/shift.ts`).
 *
 * **La columna de agentes es un dato del servidor, no una inferencia** (T-034). `agents_using` lo
 * cuenta el backend cruzando el `template_id` de cada agente-día; acá no se podría deducir, porque
 * la asignación guarda horas literales y dos plantillas distintas pueden ser las dos 07:00–15:00.
 * Son agentes distintos y de hoy en adelante.
 *
 * **No hay columna de campaña**: el frontend todavía no expone el `campaign_id` de la plantilla, que
 * el backend estrenó con T-032.
 */
interface ShiftTemplatesTableProps {
  rows: readonly ShiftTemplate[];
  /** Pide sacar de circulación una plantilla, o reponerla. Sin esto, la fila no ofrece acciones. */
  onToggleStatus?: (template: ShiftTemplate) => void;
  /**
   * Pide duplicar una plantilla (T-034). Sin esto, la fila no ofrece la acción.
   *
   * Se ofrece también en las inactivas: duplicar no la repone —la copia nace activa y aparte—, y una
   * plantilla retirada es justo de donde conviene partir para rehacerla con otra jornada.
   */
  onDuplicate?: (template: ShiftTemplate) => void;
  /**
   * Pide editar una plantilla (T-035). Sin esto, la fila no ofrece la acción.
   *
   * Se ofrece también en las inactivas: una plantilla retirada se puede corregir sin reponerla,
   * porque editarla no la vuelve a ofrecer para asignar.
   */
  onEdit?: (template: ShiftTemplate) => void;
  /**
   * Pide asignar esa plantilla a varios agentes (T-037). Sin esto, la fila no ofrece la acción.
   *
   * **Solo en las activas**, al revés que editar y duplicar: una plantilla retirada "deja de
   * ofrecerse para asignar" (C-11), así que ofrecerla acá sería ofrecer lo que el panel después no
   * va a listar.
   */
  onAssign?: (template: ShiftTemplate) => void;
}

const MUTED_CELL = "text-[12px] text-[var(--neutral-700)]";
const CELL = "px-3 py-2";

/** "Break 10:00 (15 min) · Almuerzo 12:00 (60 min)". */
function breaksLabel(template: ShiftTemplate): string {
  if (template.breaks.length === 0) return "Sin descansos";
  return template.breaks
    .map(
      (it) =>
        `${it.kind === "lunch" ? "Almuerzo" : "Break"} ${it.start} (${it.duration_minutes} min)`,
    )
    .join(" · ");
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

/**
 * El conteo de uso escrito entero, para el `title` de la celda.
 *
 * Mismo criterio que el diálogo de desactivar: la ventana ("de hoy en adelante") es parte del dato,
 * no una aclaración opcional, porque el cero no distingue "no lo usa nadie" de "no hay asignaciones
 * contables" (ver `agents_using` en `types/shift.ts`).
 */
function agentsUsingLabel(agentsUsing: number): string {
  if (agentsUsing === 0) return "Ningún agente lo tiene asignado de hoy en adelante";
  if (agentsUsing === 1) return "1 agente lo tiene asignado de hoy en adelante";
  return `${agentsUsing} agentes lo tienen asignado de hoy en adelante`;
}

export function ShiftTemplatesTable({
  rows,
  onToggleStatus,
  onDuplicate,
  onEdit,
  onAssign,
}: ShiftTemplatesTableProps) {
  const [menu, setMenu] = useState<{ template: ShiftTemplate; anchor: DOMRect } | null>(null);
  // Sin permiso de escritura la columna entera no existe, en vez de quedar vacía: una columna de
  // encabezado sin celdas debajo promete acciones que no hay (matriz de T-008).
  const hasActions =
    onToggleStatus !== undefined ||
    onDuplicate !== undefined ||
    onEdit !== undefined ||
    onAssign !== undefined;

  const menuItems = (template: ShiftTemplate): FloatingMenuItem[] => [
    ...(onDuplicate === undefined
      ? []
      : [{ label: "Duplicar…", onSelect: () => onDuplicate(template) }]),
    ...(onToggleStatus === undefined
      ? []
      : [
          {
            label: template.is_enabled ? "Desactivar…" : "Activar…",
            onSelect: () => onToggleStatus(template),
          },
        ]),
  ];

  return (
    <>
      <Table>
        <thead>
          <TheadRow>
            <Th>Turno</Th>
            <Th>Horario</Th>
            <Th>Duración</Th>
            <Th>Días</Th>
            <Th>Break y almuerzo</Th>
            <Th className="w-[90px] text-right" title="Con este turno asignado de hoy en adelante">
              Agentes
            </Th>
            {hasActions && <Th className="w-[190px]">Acciones</Th>}
          </TheadRow>
        </thead>
        <tbody>
          {rows.map((template) => (
            <tr key={template.id} className="border-b border-[var(--divider)]">
              <td className={`${CELL} font-medium`}>
                {template.name}
                {!template.is_enabled && (
                  <Badge className="ml-2 border border-[var(--divider)] text-[var(--neutral-700)]">
                    Inactivo
                  </Badge>
                )}
              </td>

              <td className={`${CELL} tabular-nums`}>
                {template.start}–{template.end}
              </td>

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

              <td className={`${CELL} ${template.breaks.length === 0 ? MUTED_CELL : "text-[13px]"}`}>
                {breaksLabel(template)}
              </td>

              {/* El número pelado y no "3 agentes": la columna ya lo rotula, y repetir el sustantivo
                  en cada fila impide comparar de arriba abajo, que es para lo que está la columna. El
                  cero se escribe igual —no es una celda vacía—, porque "ninguno de hoy en adelante" es
                  un dato y es justo el que decide si un turno se puede retirar. */}
              <td className={`${CELL} text-right tabular-nums`}>
                {/* El `title` dice la ventana que el número no puede: un "0" pelado se lee como "no lo
                    usa nadie", y lo que el conteo sabe es "ninguno de hoy en adelante". */}
                <span title={agentsUsingLabel(template.agents_using)}>{template.agents_using}</span>
              </td>

              {hasActions && (
                <td className={CELL}>
                  {/* El nombre accesible lleva el turno: una columna de botones que dicen todos
                      "Desactivar" no se distingue con un lector de pantalla. */}
                  <div className="flex flex-wrap items-center gap-3">
                    {/* A la vista, lo que se viene a hacer; duplicar y desactivar, en el menú. */}
                    {onAssign !== undefined && template.is_enabled && (
                      <button
                        type="button"
                        onClick={() => onAssign(template)}
                        aria-label={`Asignar ${template.name} a varios agentes`}
                        className="text-[13px] font-medium text-[var(--accent-700)] hover:underline"
                      >
                        Asignar
                      </button>
                    )}

                    {onEdit !== undefined && (
                      <button
                        type="button"
                        onClick={() => onEdit(template)}
                        aria-label={`Editar ${template.name}`}
                        className="text-[13px] font-medium text-[var(--accent-700)] hover:underline"
                      >
                        Editar
                      </button>
                    )}

                    {(onDuplicate !== undefined || onToggleStatus !== undefined) && (
                      <button
                        type="button"
                        aria-label={`Más acciones de ${template.name}`}
                        onClick={(event) =>
                          setMenu({ template, anchor: event.currentTarget.getBoundingClientRect() })
                        }
                        className="h-[24px] w-[24px] text-[var(--accent-700)] hover:bg-[var(--accent-100)]"
                      >
                        ⋮
                      </button>
                    )}
                  </div>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </Table>
      {menu !== null && (
        <FloatingMenu
          label={`Más acciones de ${menu.template.name}`}
          anchor={menu.anchor}
          items={menuItems(menu.template)}
          onClose={() => setMenu(null)}
        />
      )}
    </>
  );
}
