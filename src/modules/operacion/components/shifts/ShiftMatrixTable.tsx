"use client";

import { useState } from "react";

import { Select } from "@/components/ui/Select";
import { Table, Th, TheadRow } from "@/components/ui/Table";
import { WEEKDAY_LABELS } from "@/lib/utils/constants";
import { weekdayOf } from "@/lib/utils/week";

import type { IsoDate } from "../../types/primitives";
import type { ShiftTemplate } from "../../types/shift";
import { formatOpsDate, formatOpsDayLabel } from "../../utils/format";
import { formatHours } from "../../utils/shiftAssignmentForm";
import {
  formatHoursDifference,
  type AgentHoursSummary,
} from "../../utils/shiftHoursSummary";
import { templateCoversDate, type ShiftMatrix, type ShiftMatrixCell } from "../../utils/shiftMatrix";
import { formatShiftDuration, shiftTemplateDurationMinutes } from "../../utils/shiftTemplatesFilters";

/**
 * La matriz semanal de turnos, fila por agente y columna por día (T-038).
 *
 * **No pide nada**: recibe la matriz ya cruzada y avisa qué celda se corrigió. La lectura y la
 * escritura viven en `useShiftMatrix`.
 *
 * **La celda se edita de a una.** El control aparece al tocar la celda y no en las ciento y pico a la
 * vez: con doscientos agentes serían mil cuatrocientos `<select>` montados para cambiar uno. Elegir
 * varias celdas a la vez es T-056, de la grilla, y esta pantalla no lo invade.
 *
 * **Los días de descanso no se editan.** El backend saltea el turno de un día con descanso
 * (`assign_shift`), así que ofrecer el control ahí sería ofrecer una escritura que ya se sabe que no
 * va a entrar.
 */
interface ShiftMatrixTableProps {
  matrix: ShiftMatrix;
  /**
   * El resumen de horas de cada agente, indexado por `agent_id` (T-041).
   *
   * Entra ya calculado y no se deriva acá: la tabla no sabe de contratos ni de maestros, solo pinta
   * lo que le pasan. Una fila sin entrada —o con el contrato en `null`— muestra un guion en vez de
   * una diferencia inventada.
   */
  summaries: Record<string, AgentHoursSummary>;
  /** Los turnos activos de la biblioteca: es lo que la celda puede elegir. */
  templates: readonly ShiftTemplate[];
  /**
   * Pide corregir un agente-día. Sin esto, la matriz es de solo lectura —semana publicada, o sin
   * permiso de escritura— y no muestra ningún control.
   */
  onAssign?: (agentId: string, date: IsoDate, template: ShiftTemplate) => void;
  /** Hay una corrección en viaje: ninguna celda acepta otra hasta que termine. */
  isAssigning?: boolean;
}

const CELL = "px-3 py-2";
const MUTED = "text-[12px] text-[var(--neutral-700)]";

// Los días de la semana abreviados, que es lo que entra en siete columnas. Mismo criterio que la
// grilla de programación, que también los abrevia en su cabecera.
const SHORT_WEEKDAY: Record<string, string> = {
  monday: "Lun",
  tuesday: "Mar",
  wednesday: "Mié",
  thursday: "Jue",
  friday: "Vie",
  saturday: "Sáb",
  sunday: "Dom",
};

/** La cabecera de una columna: "Lun 22/12". El año queda afuera: la semana entera es del mismo. */
function columnLabel(date: IsoDate): string {
  return `${SHORT_WEEKDAY[weekdayOf(date)]} ${formatOpsDate(date).slice(0, 5)}`;
}

/** Cómo se lee un turno en el selector de la celda: "Mañana · 07:00–15:00 · 8 h". */
function templateOptionLabel(template: ShiftTemplate, date: IsoDate): string {
  const minutes = shiftTemplateDurationMinutes(template);
  const duration = minutes === null ? "" : ` · ${formatShiftDuration(minutes)}`;
  // Que el turno no programe ese día no impide asignarlo —lo que viaja es el día de la celda—, pero
  // sí es algo que conviene saber antes de elegirlo.
  const offDay = templateCoversDate(template, date)
    ? ""
    : ` · no programa ${WEEKDAY_LABELS[weekdayOf(date)].toLocaleLowerCase("es")}`;
  return `${template.name} · ${template.start}–${template.end}${duration}${offDay}`;
}

/** Lo que dice la celda cuando no se está editando. */
function cellLabel(cell: ShiftMatrixCell): string {
  if (cell.kind === "rest") return "Descansa";
  if (cell.shift === null) return "Sin turno";
  return `${cell.shift.start}–${cell.shift.end}`;
}

/**
 * El dato que no se conoce.
 *
 * La raya sola la lee el lector de pantalla como "raya", que no dice nada: el texto va al lado, para
 * el lector y no para la vista. **No nombra la causa**: puede ser que el agente no esté en el maestro
 * o que el maestro todavía esté viajando, y la pantalla lo explica arriba, donde sí lo sabe.
 */
function NoData() {
  return (
    <>
      <span aria-hidden="true" className={MUTED}>
        —
      </span>
      <span className="sr-only">Sin dato</span>
    </>
  );
}

/**
 * Las tres celdas del resumen de horas de una fila (T-041).
 *
 * **La diferencia se dice con palabras**, no solo con color: "de más" y "de menos" distinguen el
 * exceso del déficit para quien no ve el matiz del texto, y el color queda como refuerzo.
 *
 * Sin resumen —o sin contrato conocido— van guiones: el agente está en la programación pero no en el
 * maestro que se leyó, y una diferencia calculada contra un contrato que no se conoce sería un
 * número inventado.
 */
function HoursCells({ summary }: { summary: AgentHoursSummary | undefined }) {
  if (summary === undefined) {
    return (
      <>
        <td className={`${CELL} text-right`}>
          <NoData />
        </td>
        <td className={`${CELL} text-right`}>
          <NoData />
        </td>
        <td className={`${CELL} text-right`}>
          <NoData />
        </td>
      </>
    );
  }

  return (
    <>
      <td className={`${CELL} text-right tabular-nums`}>{formatHours(summary.scheduledHours)}</td>

      <td className={`${CELL} text-right tabular-nums`}>
        {summary.contractedHours === null ? <NoData /> : formatHours(summary.contractedHours)}
      </td>

      <td className={`${CELL} text-right tabular-nums`}>
        {summary.difference === null ? (
          <NoData />
        ) : summary.kind === "match" ? (
          <span className={MUTED}>Al día</span>
        ) : (
          <span className="text-[var(--accent-800)]">
            {formatHoursDifference(summary.difference)} {summary.kind === "excess" ? "de más" : "de menos"}
          </span>
        )}
      </td>
    </>
  );
}

export function ShiftMatrixTable({
  matrix,
  summaries,
  templates,
  onAssign,
  isAssigning = false,
}: ShiftMatrixTableProps) {
  // La celda que tiene el selector abierto, como `agente|fecha`, o `null`. Es estado de la tabla y
  // no de cada celda: solo una se edita a la vez.
  const [editing, setEditing] = useState<string | null>(null);
  /**
   * La celda cuyo botón tiene que recuperar el foco al volver a montarse, o `null`.
   *
   * Sin esto, elegir un turno desmonta el `<select>` y el foco cae en el `body`: con teclado habría
   * que recorrer la tabla entera de nuevo por cada celda que se corrige. **Solo en el cierre
   * explícito** —elegir o cancelar con Escape—, nunca al perder el foco: ahí la persona se fue a otro
   * lado a propósito y devolvérselo sería quitárselo.
   */
  const [refocus, setRefocus] = useState<string | null>(null);
  const canEdit = onAssign !== undefined;

  function closeEditor(key: string) {
    setEditing(null);
    setRefocus(key);
  }

  function handlePick(agentId: string, date: IsoDate, templateId: string) {
    const template = templates.find((it) => it.id === templateId);
    // La biblioteca pudo cambiar en otra pestaña: sin la plantilla no hay nada que mandar.
    if (template === undefined || onAssign === undefined) return;
    closeEditor(`${agentId}|${date}`);
    onAssign(agentId, date, template);
  }

  return (
    <Table>
      <thead>
        <TheadRow>
          {/* Doce columnas no entran a ancho de laptop: el nombre queda fijo para no perder de quién
              es la fila al desplazarse. */}
          <Th className="sticky left-0 z-10 w-[220px] bg-[var(--bg)]">Agente</Th>
          {matrix.dates.map((date) => (
            <Th key={date} className="w-[150px]">
              {columnLabel(date)}
            </Th>
          ))}
          <Th className="w-[110px] text-right">Días sin turno</Th>
          <Th className="w-[130px] text-right" title="Horas de la jornada asignada en la semana">
            Horas asignadas
          </Th>
          <Th className="w-[130px] text-right" title="Horas contratadas por semana">
            Contratadas (sem.)
          </Th>
          <Th className="w-[140px] text-right">Diferencia</Th>
        </TheadRow>
      </thead>
      <tbody>
        {matrix.rows.map((row) => (
          <tr key={row.agentId} className="border-b border-[var(--divider)]">
            {/* `title` y recorte: un nombre largo haría crecer el alto de la fila y descolocaría la
                lectura de las siete columnas. */}
            <td className={`${CELL} sticky left-0 z-10 max-w-[220px] truncate bg-[var(--bg)] font-medium`}>
              <span title={row.fullName}>{row.fullName}</span>
            </td>

            {row.cells.map((cell) => {
              const key = `${row.agentId}|${cell.date}`;
              const isEditing = editing === key;
              // El hueco se resalta; el descanso no, porque no le falta nada.
              const missing = cell.kind === "none";

              return (
                <td
                  key={cell.date}
                  className={`${CELL} ${missing ? "bg-[var(--accent-100)]" : ""}`}
                >
                  {isEditing ? (
                    <Select
                      // El foco entra solo: la celda se tocó para editarla, y sin esto habría que
                      // volver a tocarla para abrir la lista.
                      autoFocus
                      value=""
                      disabled={isAssigning}
                      aria-label={`Turno de ${row.fullName} el ${formatOpsDayLabel(cell.date)}`}
                      onBlur={() => setEditing(null)}
                      onKeyDown={(event) => {
                        // Escape cancela sin elegir nada y deja el foco en la celda: la lista nativa
                        // lo consume para cerrarse, así que al llegar acá ya está cerrada.
                        if (event.key === "Escape") closeEditor(key);
                      }}
                      onChange={(event) => handlePick(row.agentId, cell.date, event.target.value)}
                      className="h-[32px] w-full text-[12px]"
                    >
                      <option value="">Elegir turno…</option>
                      {templates.map((template) => (
                        <option key={template.id} value={template.id}>
                          {templateOptionLabel(template, cell.date)}
                        </option>
                      ))}
                    </Select>
                  ) : canEdit && cell.kind !== "rest" ? (
                    <button
                      type="button"
                      ref={(node) => {
                        if (node === null || refocus !== key) return;
                        node.focus();
                        setRefocus(null);
                      }}
                      onClick={() => setEditing(key)}
                      disabled={isAssigning}
                      // El nombre accesible dice a quién y qué día: una tabla de botones que dicen
                      // "07:00–15:00" no se distingue con un lector de pantalla.
                      aria-label={`${cellLabel(cell)} · ${row.fullName} el ${formatOpsDayLabel(cell.date)}. Cambiar el turno`}
                      className={`w-full text-left text-[13px] tabular-nums hover:underline disabled:opacity-45 ${
                        missing ? "text-[var(--accent-800)]" : "text-[var(--text)]"
                      }`}
                    >
                      {cellLabel(cell)}
                    </button>
                  ) : (
                    <span
                      className={`text-[13px] tabular-nums ${
                        cell.kind === "shift" ? "" : MUTED
                      } ${missing ? "text-[var(--accent-800)]" : ""}`}
                    >
                      {cellLabel(cell)}
                    </span>
                  )}
                </td>
              );
            })}

            {/* El número pelado: la columna ya lo rotula, y así se compara de arriba abajo, que es
                para lo que está. El cero también se escribe. */}
            <td className={`${CELL} text-right tabular-nums`}>{row.missingDays}</td>

            <HoursCells summary={summaries[row.agentId]} />
          </tr>
        ))}
      </tbody>
    </Table>
  );
}
