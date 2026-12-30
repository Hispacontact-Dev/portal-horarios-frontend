"use client";

import { useState } from "react";

import { Select } from "@/components/ui/Select";
import { Table, Th, TheadRow } from "@/components/ui/Table";
import { weekdayOf } from "@/lib/utils/week";

import type { AbsenceStatus } from "../../types/absenceStatus";
import type { IsoDate } from "../../types/primitives";
import { formatOpsDate, formatOpsDayLabel } from "../../utils/format";
import { restCellBlock, type RestMatrix, type RestMatrixRow } from "../../utils/restMatrix";

/**
 * La matriz semanal de descansos, fila por agente y columna por día (T-042), con la asignación de un
 * agente-día (T-043).
 *
 * **No pide nada**: recibe la matriz ya cruzada y avisa qué celda se quiere asignar. La lectura vive
 * en `useWeekRests`, el cruce en `buildRestMatrix` y la escritura en `useRestAssignment`.
 *
 * **La celda se asigna de a una.** El control aparece al tocar la celda y no en las ciento y pico a
 * la vez, igual que en la matriz de turnos: asignarle el descanso a varios agentes es T-044 y tiene
 * su propio camino.
 *
 * **Una celda que ya descansa no se asigna, se modifica** (T-045): tocarla pide abrir el panel para
 * moverla o quitarla. La que `restCellBlock` frena no se ofrece.
 *
 * **El descanso se dice con la palabra y no solo con el color**: el fondo resalta la celda para
 * poder barrer la semana de un vistazo, pero quien no distingue ese matiz lee "Descansa" igual.
 */
interface RestMatrixTableProps {
  matrix: RestMatrix;
  /**
   * Los estados de ausencia habilitados: es lo que la celda puede elegir.
   *
   * Vacío es un catálogo sin estados —en el backend arranca así—, y entonces no hay nada que elegir:
   * la celda no ofrece el control en vez de abrir una lista vacía.
   */
  statuses?: readonly AbsenceStatus[];
  /**
   * Pide asignar el descanso de un agente-día. Sin esto la tabla es de solo consulta: semana
   * publicada, rol sin permiso de escritura o programación todavía sin leer.
   */
  onAssign?: (agentId: string, date: IsoDate, statusId: string) => void;
  /** Pide mover o quitar un descanso ya asignado. Sin esto las celdas de descanso son solo texto. */
  onModify?: (row: RestMatrixRow, date: IsoDate) => void;
  /** Hay un guardado en viaje: ninguna celda acepta otro hasta que termine. */
  isSaving?: boolean;
}

const CELL = "px-3 py-2";
const MUTED = "text-[12px] text-[var(--neutral-700)]";

// Los días de la semana abreviados, que es lo que entra en siete columnas. Mismo criterio que la
// matriz de turnos y que la cabecera de la grilla.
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

export function RestMatrixTable({
  matrix,
  statuses = [],
  onAssign,
  onModify,
  isSaving = false,
}: RestMatrixTableProps) {
  /** La celda que tiene el selector abierto, como `agente|fecha`, o `null`. */
  const [editing, setEditing] = useState<string | null>(null);
  /**
   * La celda que tiene que recuperar el foco al cerrarse el selector.
   *
   * Sin esto, cerrar con Escape deja el foco en el `<body>` y quien navega con teclado vuelve al
   * principio de la tabla. Mismo recurso que la matriz de turnos.
   */
  const [refocus, setRefocus] = useState<string | null>(null);
  // Sin estados que elegir no hay nada que ofrecer, aunque haya permiso de escritura.
  const canEdit = onAssign !== undefined && statuses.length > 0;

  function closeEditor(key: string) {
    setEditing(null);
    setRefocus(key);
  }

  function handlePick(agentId: string, date: IsoDate, statusId: string) {
    // La opción de encabezado no es un estado: un `<select>` nativo no la dispara porque ya está
    // elegida, pero mandarla sería un `status_id` vacío que el backend contesta con un 422.
    if (onAssign === undefined || statusId === "") return;
    closeEditor(`${agentId}|${date}`);
    onAssign(agentId, date, statusId);
  }

  return (
    <Table>
      <thead>
        <TheadRow>
          {/* Nueve columnas no entran a ancho de laptop: el nombre queda fijo para no perder de quién
              es la fila al desplazarse. Mismo recurso que la matriz de turnos. */}
          <Th className="sticky left-0 z-10 w-[220px] bg-[var(--bg)]">Agente</Th>
          {matrix.dates.map((date) => (
            <Th key={date} className="w-[120px]">
              {columnLabel(date)}
            </Th>
          ))}
          <Th className="w-[120px] text-right">Descansos</Th>
        </TheadRow>
      </thead>

      <tbody>
        {matrix.rows.map((row) => (
          <tr key={row.agentId} className="border-b border-[var(--divider)]">
            {/* `title` y recorte: un nombre largo haría crecer el alto de la fila y descolocaría la
                lectura de las siete columnas. */}
            <td
              className={`${CELL} sticky left-0 z-10 max-w-[220px] truncate bg-[var(--bg)] font-medium`}
            >
              <span title={row.fullName}>{row.fullName}</span>
            </td>

            {row.cells.map((cell) => {
              const key = `${row.agentId}|${cell.date}`;
              const block = restCellBlock(cell);
              const dayLabel = formatOpsDayLabel(cell.date);

              return (
                <td
                  key={cell.date}
                  className={`${CELL} ${cell.resting ? "bg-[var(--accent-100)]" : ""}`}
                >
                  {editing === key ? (
                    <Select
                      // El foco entra solo: la celda se tocó para asignarla, y sin esto habría que
                      // volver a tocarla para abrir la lista.
                      autoFocus
                      value=""
                      disabled={isSaving}
                      aria-label={`Estado del descanso de ${row.fullName} el ${dayLabel}`}
                      onBlur={() => setEditing(null)}
                      onKeyDown={(event) => {
                        // Escape cancela sin elegir y deja el foco en la celda: la lista nativa lo
                        // consume para cerrarse, así que al llegar acá ya está cerrada.
                        if (event.key === "Escape") closeEditor(key);
                      }}
                      onChange={(event) => handlePick(row.agentId, cell.date, event.target.value)}
                      className="h-[32px] w-full text-[12px]"
                    >
                      <option value="">Elegir estado…</option>
                      {statuses.map((status) => (
                        <option key={status.id} value={status.id}>
                          {status.name}
                        </option>
                      ))}
                    </Select>
                  ) : cell.resting && onModify !== undefined ? (
                    <button
                      type="button"
                      onClick={() => onModify(row, cell.date)}
                      disabled={isSaving}
                      aria-label={`Modificar el descanso de ${row.fullName} el ${dayLabel}`}
                      title="Mover o quitar el descanso"
                      className="w-full text-left text-[13px] text-[var(--accent-800)] hover:underline disabled:opacity-45"
                    >
                      Descansa
                    </button>
                  ) : cell.resting ? (
                    <span className="text-[13px] text-[var(--accent-800)]">Descansa</span>
                  ) : canEdit && block === null ? (
                    <button
                      type="button"
                      ref={(node) => {
                        if (node === null || refocus !== key) return;
                        node.focus();
                        setRefocus(null);
                      }}
                      onClick={() => setEditing(key)}
                      disabled={isSaving}
                      // El nombre accesible dice a quién y qué día: una tabla de botones que dicen
                      // "raya" no se distingue con un lector de pantalla.
                      aria-label={`Asignar descanso a ${row.fullName} el ${dayLabel}`}
                      title="Asignar descanso"
                      className={`w-full text-left text-[13px] ${MUTED} hover:underline disabled:opacity-45`}
                    >
                      <span aria-hidden="true">—</span>
                    </button>
                  ) : (
                    <>
                      {/* La raya sola la lee el lector de pantalla como "raya", que no dice nada: el
                          texto va al lado, para el lector y no para la vista. El motivo del
                          impedimento va en el `title` cuando hay uno que decir. */}
                      <span
                        aria-hidden="true"
                        className={MUTED}
                        {...(block === null ? {} : { title: block })}
                      >
                        —
                      </span>
                      <span className="sr-only">
                        {block === null ? "No descansa" : `No descansa. ${block}`}
                      </span>
                    </>
                  )}
                </td>
              );
            })}

            {/* El número pelado: la columna ya lo rotula, y así se compara de arriba abajo. El cero
                también se escribe, que es justo el que hay que ver. */}
            <td className={`${CELL} text-right tabular-nums`}>{row.restCount}</td>
          </tr>
        ))}
      </tbody>

      {/* El conteo por día va en el pie de la tabla y no en un párrafo aparte: es por columna, así
          que tiene que quedar debajo de su columna para poder leerse como su total. */}
      <tfoot>
        <tr className="border-t border-[rgba(29,31,32,.35)]">
          <Th scope="row" className="sticky left-0 z-10 bg-[var(--bg)]">
            Descansan ese día
          </Th>
          {matrix.countByDate.map((count, index) => (
            <td
              key={matrix.dates[index]}
              className={`${CELL} text-[13px] tabular-nums text-[var(--text)]`}
            >
              {count}
            </td>
          ))}
          <td className={`${CELL} text-right text-[13px] font-medium tabular-nums`}>
            {matrix.total}
          </td>
        </tr>
      </tfoot>
    </Table>
  );
}
