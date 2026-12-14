"use client";

import { useId } from "react";

import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/ErrorState";

import { useAgentBulkFile } from "../../hooks/useAgentBulkFile";
import type { Activity } from "../../types/activity";
import type { Campaign } from "../../types/campaign";
import type { AgentBulkIssue, AgentBulkRowReport } from "../../utils/agentBulkRead";
import { OpsSkeleton } from "../shared/OpsSkeleton";

/**
 * Qué dice el archivo de carga masiva antes de enviar nada (T-019).
 *
 * **Lee y cuenta; no manda.** Enviar el lote, corregir las filas en una vista previa y reportar lo
 * que el backend contestó son T-020 y T-021. Lo que acá se decide es si el archivo está en
 * condiciones, y eso se responde con cada problema ubicado en su línea y su columna.
 *
 * Solo presenta: la lectura y la validación son de `utils/agentBulkRead.ts`, y el archivo y los
 * catálogos los junta `useAgentBulkFile`.
 */
interface AgentBulkReviewProps {
  campaign: Campaign;
  activities: readonly Activity[];
  /** Si el catálogo de la campaña ya está resuelto; sin él la validación no puede arrancar. */
  activitiesReady: boolean;
}

const MUTED = "text-[var(--neutral-700)]";

/** El rótulo de la columna donde está el problema, o nada si es de la fila entera. */
function issueLocation(issue: AgentBulkIssue): string {
  return issue.column === null ? "" : ` · ${issue.column}`;
}

function RowIssues({ row }: { row: AgentBulkRowReport }) {
  const hasError = row.issues.some((issue) => issue.level === "error");
  const name = row.cells.nombre_completo.trim();

  return (
    <li className="flex flex-col gap-0.5 border-l-2 pl-3" style={{ borderColor: hasError ? "var(--accent-800)" : "var(--accent)" }}>
      <p className="font-medium">
        Línea {row.lineNumber}
        {name !== "" && <span className={`ml-1.5 font-normal ${MUTED}`}>{name}</span>}
      </p>
      {row.issues.map((issue, index) => (
        <p
          // Dos problemas de la misma fila pueden ser de la misma columna —dos actividades que no
          // existen—, así que la posición es lo único que los distingue.
          key={`${issue.column ?? "fila"}-${index}`}
          className={issue.level === "error" ? "text-[var(--accent-800)]" : MUTED}
        >
          {issue.level === "error" ? "Error" : "Advertencia"}
          {issueLocation(issue)}: {issue.message}
        </p>
      ))}
    </li>
  );
}

export function AgentBulkReview({
  campaign,
  activities,
  activitiesReady,
}: AgentBulkReviewProps) {
  const inputId = useId();
  const file = useAgentBulkFile({ campaign, activities, activitiesReady });
  const { report } = file;

  // Las filas sin nada que decir no se listan: el resumen ya las contó, y una lista de doscientas
  // líneas correctas taparía las que hay que mirar.
  const withIssues = report?.rows.filter((row) => row.issues.length > 0) ?? [];

  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-[13px] font-semibold">Revisar un archivo</h3>
      <p className={`text-[12px] ${MUTED}`}>
        Elegí el CSV lleno y se revisa acá mismo, sin enviar nada todavía.
      </p>

      <div className="flex flex-wrap items-center gap-2.5">
        {/* El input va primero y escondido, y el rótulo es lo que se ve: `sr-only` no lo saca del
            orden de tabulación, así que el control sigue llegando con Tab y abriendo con Enter. Como
            el anillo de foco se dibujaría sobre algo invisible, el rótulo lo toma prestado con
            `peer-focus-visible`, que es la única forma de que quien navega con teclado vea dónde
            está parado. */}
        <input
          id={inputId}
          type="file"
          accept=".csv,text/csv"
          className="peer sr-only"
          onChange={(event) => {
            const chosen = event.target.files?.[0];
            if (chosen !== undefined) void file.selectFile(chosen);
            // Se limpia el valor para que volver a elegir el mismo archivo —después de corregirlo—
            // vuelva a disparar el `change`, que si no se queda callado.
            event.target.value = "";
          }}
        />
        <label
          htmlFor={inputId}
          className="font-heading inline-flex h-[38px] cursor-pointer items-center border border-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-700)] hover:bg-[var(--accent-100)] peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--accent)]"
        >
          Elegir archivo
        </label>

        {file.fileName !== null && (
          <>
            <span className="text-[13px]">{file.fileName}</span>
            <Button type="button" variant="secondary" onClick={file.clear}>
              Quitar
            </Button>
          </>
        )}
      </div>

      {file.readError !== null && (
        <p role="alert" className="text-[13px] text-[var(--accent-800)]">
          {file.readError}
        </p>
      )}

      {file.agentsError !== null && (
        <ErrorState message={file.agentsError.message} onRetry={file.retryAgents} />
      )}

      {(file.isReading || file.isWaitingForContext) && file.agentsError === null && (
        <OpsSkeleton rows={3} label="Revisando el archivo…" />
      )}

      {report !== null && report.fileIssues.length > 0 && (
        <div role="alert" className="flex flex-col gap-1 text-[13px] text-[var(--accent-800)]">
          {report.fileIssues.map((issue) => (
            <p key={issue}>{issue}</p>
          ))}
        </div>
      )}

      {report !== null && report.fileIssues.length === 0 && (
        <div className="flex flex-col gap-3 text-[13px]">
          <div className="flex flex-wrap gap-5 border-y border-[var(--divider)] py-2.5">
            <p>
              <span className="font-heading text-[20px] font-semibold tabular-nums">
                {report.summary.valid}
              </span>
              <span className={`ml-1.5 ${MUTED}`}>
                {report.summary.valid === 1 ? "fila válida" : "filas válidas"}
              </span>
            </p>
            <p>
              <span className="font-heading text-[20px] font-semibold tabular-nums">
                {report.summary.warning}
              </span>
              <span className={`ml-1.5 ${MUTED}`}>con advertencia</span>
            </p>
            <p>
              <span className="font-heading text-[20px] font-semibold tabular-nums text-[var(--accent-800)]">
                {report.summary.error}
              </span>
              <span className={`ml-1.5 ${MUTED}`}>con error</span>
            </p>
          </div>

          {/* Las advertencias se cargan igual; los errores no. Decirlo acá evita tener que deducirlo
              de los tres números. */}
          <p className={MUTED}>
            {report.summary.error === 0
              ? "Ninguna fila tiene errores: el archivo está en condiciones de cargarse."
              : report.summary.error === 1
                ? "La fila con error no se va a cargar; las demás sí."
                : `Las ${report.summary.error} filas con error no se van a cargar; las demás sí.`}
            {report.summary.warning > 0 &&
              " Las filas con advertencia se cargan, pero quedan incompletas."}
          </p>

          {withIssues.length > 0 && (
            <ul className="flex flex-col gap-2">
              {withIssues.map((row) => (
                <RowIssues key={row.lineNumber} row={row} />
              ))}
            </ul>
          )}

          {/* Lo que todavía no existe se dice, por lo mismo que lo dice el resto del panel: la
              pantalla que envía el lote es T-020. */}
          <p className={`text-[12px] ${MUTED}`}>
            Cargar las filas válidas todavía no está disponible: por ahora esta pantalla solo revisa
            el archivo.
          </p>
        </div>
      )}
    </section>
  );
}
