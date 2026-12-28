"use client";

import { Table, Th, TheadRow } from "@/components/ui/Table";
import { weekdayOf } from "@/lib/utils/week";

import type { IsoDate } from "../../types/primitives";
import { formatOpsDate } from "../../utils/format";
import type { RestMatrix } from "../../utils/restMatrix";

/**
 * La matriz semanal de descansos, fila por agente y columna por día (T-042).
 *
 * **No pide nada y no escribe nada**: recibe la matriz ya cruzada y la pinta. La lectura vive en
 * `useWeekRests` y el cruce en `buildRestMatrix`. Asignar el descanso es T-043, moverlo T-045 y el
 * panel de quién descansa cada día T-046: esta tabla no ofrece ninguna acción en la celda.
 *
 * **El descanso se dice con la palabra y no solo con el color**: el fondo resalta la celda para
 * poder barrer la semana de un vistazo, pero quien no distingue ese matiz lee "Descansa" igual.
 */
interface RestMatrixTableProps {
  matrix: RestMatrix;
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

export function RestMatrixTable({ matrix }: RestMatrixTableProps) {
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

            {row.cells.map((cell) => (
              <td
                key={cell.date}
                className={`${CELL} ${cell.resting ? "bg-[var(--accent-100)]" : ""}`}
              >
                {cell.resting ? (
                  <span className="text-[13px] text-[var(--accent-800)]">Descansa</span>
                ) : (
                  <>
                    {/* La raya sola la lee el lector de pantalla como "raya", que no dice nada: el
                        texto va al lado, para el lector y no para la vista. */}
                    <span aria-hidden="true" className={MUTED}>
                      —
                    </span>
                    <span className="sr-only">No descansa</span>
                  </>
                )}
              </td>
            ))}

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
