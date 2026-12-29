"use client";

import { Input } from "@/components/ui/Input";
import { Table, Th, TheadRow } from "@/components/ui/Table";
import { cn } from "@/lib/utils/cn";

import type {
  AgentBulkEdits,
  AgentBulkIssue,
  AgentBulkRowReport,
  AgentTemplateColumn,
} from "../../utils/agentBulkRead";
import { AGENT_TEMPLATE_HEADERS } from "../../utils/agentBulkTemplate";

/**
 * El archivo tal como quedó leído: una fila por línea y una columna por columna (T-020).
 *
 * **Reemplaza a la lista de problemas de T-019 porque el problema solo se entiende al lado de su
 * celda.** "Falta la campaña" dicho aparte obliga a abrir Excel para ver qué había escrito ahí; acá
 * la celda está a la vista, con su valor y su error, y por eso la tabla muestra **todas** las filas
 * y no solo las que tienen algo que decir: lo que se está revisando es el archivo, no una lista de
 * errores.
 *
 * Los encabezados son los del archivo (`nombre_completo`, `campana`, …) y no rótulos en prosa: son
 * los que la persona tiene en su planilla, y nombrarlos distinto haría que el error apunte a una
 * columna que en Excel no existe.
 *
 * **Se corrige acá mismo**: la celda con error se escribe en la tabla y la fila se revalida sola, en
 * vez de mandar a arreglar el archivo en Excel y volver a elegirlo. Lo corregido no toca el archivo:
 * vive en el estado de la pantalla hasta que se confirma la carga.
 *
 * Solo presenta: valida `utils/agentBulkRead.ts`.
 */
interface AgentBulkPreviewProps {
  rows: readonly AgentBulkRowReport[];
  /** Lo ya corregido: esas celdas siguen siendo editables aunque su error haya desaparecido. */
  edits: AgentBulkEdits;
  onEditCell: (lineNumber: number, column: AgentTemplateColumn, value: string) => void;
}

// Las columnas de la plantilla más la de la línea: es el ancho de la fila que lista los problemas.
const COLUMN_COUNT = AGENT_TEMPLATE_HEADERS.length + 1;

const MUTED = "text-[var(--neutral-700)]";

/** Lo peor que tiene la fila, que es lo que decide cómo se marca. */
function rowLevel(row: AgentBulkRowReport): "error" | "warning" | null {
  if (row.issues.some((issue) => issue.level === "error")) return "error";
  return row.issues.length > 0 ? "warning" : null;
}

/** Los problemas de la fila agrupados por la columna que los tiene. */
function issuesByColumn(row: AgentBulkRowReport): Map<AgentTemplateColumn, AgentBulkIssue[]> {
  const index = new Map<AgentTemplateColumn, AgentBulkIssue[]>();

  for (const issue of row.issues) {
    if (issue.column === null) continue;
    const found = index.get(issue.column);
    if (found === undefined) index.set(issue.column, [issue]);
    else found.push(issue);
  }

  return index;
}

/** El texto del problema, con su columna cuando la tiene. */
function issueText(issue: AgentBulkIssue): string {
  const level = issue.level === "error" ? "Error" : "Advertencia";
  const where = issue.column === null ? "" : ` · ${issue.column}`;
  return `${level}${where}: ${issue.message}`;
}

interface PreviewRowProps {
  row: AgentBulkRowReport;
  /** Las columnas de esta fila que ya se corrigieron. */
  edited: Partial<Record<AgentTemplateColumn, string>> | undefined;
  onEditCell: (lineNumber: number, column: AgentTemplateColumn, value: string) => void;
}

function PreviewRow({ row, edited, onEditCell }: PreviewRowProps) {
  const level = rowLevel(row);
  const byColumn = issuesByColumn(row);

  return (
    <>
      <tr className="border-b border-[var(--divider)]">
        <td
          className="border-l-2 px-3 py-1.5 text-[12px] tabular-nums"
          style={{
            borderColor:
              level === "error"
                ? "var(--accent-800)"
                : level === "warning"
                  ? "var(--accent)"
                  : "transparent",
          }}
        >
          {row.lineNumber}
        </td>

        {AGENT_TEMPLATE_HEADERS.map((column) => {
          const cellIssues = byColumn.get(column) ?? [];
          const hasError = cellIssues.some((issue) => issue.level === "error");
          const value = row.cells[column];

          // Una celda ya corregida **sigue** siendo un campo aunque su error se haya ido: el error
          // se evalúa en cada tecla, así que escribir "37.5" sobre un cero lo deja de ser al teclear
          // el "3" y el campo desaparecería con el "7.5" todavía sin escribir.
          const editable = hasError || edited?.[column] !== undefined;

          return (
            <td
              key={column}
              className={cn(
                "px-3 py-1.5 text-[12px]",
                hasError && !editable && "font-medium text-[var(--accent-800)]",
              )}
            >
              {editable ? (
                <Input
                  value={value}
                  onChange={(event) => onEditCell(row.lineNumber, column, event.target.value)}
                  // La celda no tiene rótulo visible —el encabezado está lejos, arriba de todo—, así
                  // que el nombre de la columna y la línea son lo que la nombra al navegar a ciegas.
                  aria-label={`${column}, línea ${row.lineNumber}`}
                  aria-invalid={hasError}
                  className={cn(
                    "h-[30px] w-full min-w-[140px] text-[12px]",
                    hasError && "border-[var(--accent-800)]",
                  )}
                />
              ) : // La celda vacía se dice, no se deja en blanco: en blanco no se distingue de una
              // celda que la tabla no alcanzó a pintar, y el error de al lado habla de ella.
              value.trim() === "" ? (
                <span className={MUTED}>—</span>
              ) : (
                value
              )}
            </td>
          );
        })}
      </tr>

      {/* Los mensajes van debajo de su fila y no en una columna aparte: son de largo variable y una
          columna de mensajes dejaría las celdas, que es lo que hay que leer, fuera de la pantalla. */}
      {row.issues.length > 0 && (
        <tr className="border-b border-[var(--divider)]">
          <td colSpan={COLUMN_COUNT} className="px-3 pb-1.5 text-[12px]">
            {row.issues.map((issue, index) => (
              <p
                // Dos problemas de la misma fila pueden ser de la misma columna —dos actividades que
                // no existen—, así que la posición es lo único que los distingue.
                key={`${issue.column ?? "fila"}-${index}`}
                className={issue.level === "error" ? "text-[var(--accent-800)]" : MUTED}
              >
                {issueText(issue)}
              </p>
            ))}
          </td>
        </tr>
      )}
    </>
  );
}

export function AgentBulkPreview({ rows, edits, onEditCell }: AgentBulkPreviewProps) {
  return (
    // Dos barras y no una: el archivo crece hacia abajo —doscientas filas no entran en el modal— y
    // las cinco columnas de la plantilla no entran a lo ancho.
    <div className="max-h-[340px] overflow-auto border border-[var(--divider)]">
      <Table>
        <thead>
          <TheadRow>
            <Th className="whitespace-nowrap">Línea</Th>
            {AGENT_TEMPLATE_HEADERS.map((column) => (
              <Th key={column} className="whitespace-nowrap normal-case tracking-normal">
                {column}
              </Th>
            ))}
          </TheadRow>
        </thead>
        <tbody>
          {rows.map((row) => (
            <PreviewRow
              key={row.lineNumber}
              row={row}
              edited={edits.get(row.lineNumber)}
              onEditCell={onEditCell}
            />
          ))}
        </tbody>
      </Table>
    </div>
  );
}
