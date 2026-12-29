"use client";

import { useId, useState } from "react";

import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/ErrorState";

import { useAgentBulkFile } from "../../hooks/useAgentBulkFile";
import { AGENT_BULK_BATCH_SIZE, useAgentBulkSubmit } from "../../hooks/useAgentBulkSubmit";
import type { Activity } from "../../types/activity";
import type { AgentBulkRow } from "../../types/agent";
import type { Campaign } from "../../types/campaign";
import type { AgentBulkRowReport } from "../../utils/agentBulkRead";
import { OpsSkeleton } from "../shared/OpsSkeleton";
import { AgentBulkPreview } from "./AgentBulkPreview";
import { AgentBulkResult } from "./AgentBulkResult";

/**
 * Revisar el archivo de carga masiva, corregirlo y confirmarlo (T-019 y T-020).
 *
 * **Las tres pantallas son una sola**: elegir el archivo, corregirlo y cargarlo pasan en este mismo
 * panel, sin modales encima de modales —este panel ya vive dentro del de la plantilla— y sin perder
 * lo corregido al pasar de una a la otra. Lo que cambia es cuál de los tres momentos se muestra, que
 * lo decide el estado del envío.
 *
 * **Lo corregido no toca el archivo.** Vive en `useAgentBulkFile` hasta que se confirma: el CSV
 * original queda como está, y quien lo mande de nuevo manda lo que escribió, no lo que corrigió acá.
 *
 * Solo presenta: la lectura y la validación son de `utils/agentBulkRead.ts`, el archivo y los
 * catálogos los junta `useAgentBulkFile`, y el envío por tandas es de `useAgentBulkSubmit`.
 */
interface AgentBulkReviewProps {
  campaign: Campaign;
  activities: readonly Activity[];
  /** Si el catálogo de la campaña ya está resuelto; sin él la validación no puede arrancar. */
  activitiesReady: boolean;
  /**
   * Avisa cuántos agentes entraron, para que la lista de atrás deje de estar vieja.
   *
   * La lista del maestro es otra lectura, con sus propios filtros: este panel no la conoce y por eso
   * el refresco lo hace quien la monta.
   */
  onLoaded: (created: number) => void;
  /**
   * Avisa que hay un envío en curso.
   *
   * Es lo que deja cerrar o no la ventana: cerrarla desmontaría este panel con el envío a mitad de
   * camino, y al reabrirlo el envío arrancaría de cero sobre filas que ya entraron. El modal es del
   * portal (`components/ui/Modal.tsx`), así que quien lo monta es el único que puede sostenerlo.
   */
  onSendingChange: (isSending: boolean) => void;
}

const MUTED = "text-[var(--neutral-700)]";

export function AgentBulkReview({
  campaign,
  activities,
  activitiesReady,
  onLoaded,
  onSendingChange,
}: AgentBulkReviewProps) {
  const inputId = useId();
  const file = useAgentBulkFile({ campaign, activities, activitiesReady });
  const submit = useAgentBulkSubmit();
  // La confirmación es un paso de esta pantalla y no un modal: abrir un diálogo encima del de la
  // plantilla dejaría la vista previa tapada justo cuando hay que mirarla por última vez.
  const [isConfirming, setConfirming] = useState(false);
  /**
   * Las filas tal como estaban cuando se confirmó, congeladas.
   *
   * **El informe no sirve para leer el resultado.** `report` es un derivado vivo del maestro, y al
   * terminar el envío se pide el maestro de nuevo: mientras esa lectura viaja el informe queda en
   * `null`, y cuando vuelve trae a los agentes recién creados, así que revalida sus propias filas
   * como nombre repetido. Leer el resultado de ahí mostraría las altas que acaban de entrar como si
   * fueran filas con error del archivo. La foto se saca antes de mandar, que es el único momento en
   * que el informe describe lo que se está por enviar.
   */
  const [sentRows, setSentRows] = useState<readonly AgentBulkRowReport[]>([]);
  const { report } = file;

  // Solo las filas que la revisión dejó listas. Las que tienen error no viajan: el backend las
  // rechazaría de a una —o, con una celda mal formada, rechazaría el lote entero— y la persona ya
  // vio por qué en su fila.
  const rowsToSend: AgentBulkRow[] =
    report === null
      ? []
      : report.rows.flatMap((row) =>
          // `row_number` es la línea del archivo: es lo que el backend devuelve al saltar una fila, y
          // así el motivo cae en la línea que la persona tiene abierta en Excel.
          row.create === null ? [] : [{ ...row.create, row_number: row.lineNumber }],
        );

  async function handleConfirm() {
    setConfirming(false);
    // Antes de mandar: después, el informe ya no describe este envío.
    setSentRows(report?.rows ?? []);
    onSendingChange(true);
    const result = await submit.send(rowsToSend);
    onSendingChange(false);
    // Los que acaban de entrar ya ocupan su nombre: sin volver a pedir el maestro, un segundo
    // archivo con las mismas filas se vería como válido y recién el backend diría que no.
    file.refreshAgents();
    // Aunque la carga se haya cortado: lo que alcanzó a entrar está en el maestro, y es justo el caso
    // en el que hay que ir a mirarlo.
    if (result.created.length > 0) onLoaded(result.created.length);
  }

  function handleAnother() {
    submit.reset();
    file.clear();
    setSentRows([]);
  }

  const progressPercent =
    submit.state.total === 0 ? 0 : Math.round((submit.state.sent / submit.state.total) * 100);

  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-[13px] font-semibold">Cargar un archivo</h3>

      {submit.state.status === "done" ? (
        <AgentBulkResult
          state={submit.state}
          campaign={campaign}
          rows={sentRows}
          onAnother={handleAnother}
        />
      ) : submit.state.status === "sending" ? (
        <div className="flex flex-col gap-1.5 text-[13px]">
          {/* `role="status"` y no una alerta: es un avance esperado, y una alerta interrumpiría al
              lector de pantalla en cada tanda. El rótulo cuenta filas y no tandas porque las filas
              son lo que la persona puso en el archivo. */}
          <p role="status">
            Cargando {submit.state.sent} de {submit.state.total}{" "}
            {submit.state.total === 1 ? "fila" : "filas"}…
          </p>
          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={submit.state.total}
            aria-valuenow={submit.state.sent}
            aria-label="Avance de la carga"
            className="h-1.5 w-full bg-[var(--accent-150)]"
          >
            <div
              className="h-full bg-[var(--accent)] transition-[width] duration-200"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
          <p className={`text-[12px] ${MUTED}`}>
            No cierres esta ventana hasta que termine: lo que ya entró queda cargado.
          </p>
        </div>
      ) : (
        <>
          <p className={`text-[12px] ${MUTED}`}>
            Elegí el CSV lleno: se revisa acá mismo y no se manda nada hasta que lo confirmes.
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

              <AgentBulkPreview rows={report.rows} edits={file.edits} onEditCell={file.editCell} />

              {isConfirming ? (
                <div className="flex flex-col gap-2 border border-[var(--accent)] bg-[var(--accent-100)] p-3">
                  <p className="font-semibold">
                    ¿Cargar {rowsToSend.length}{" "}
                    {rowsToSend.length === 1 ? "agente" : "agentes"} en {campaign.name}?
                  </p>
                  <p className={MUTED}>
                    {/* Las tres cosas que no se ven en el botón y cambian lo que va a pasar: qué queda
                        afuera, qué entra a medias y que el alta es inmediata. */}
                    Se crean activos y van a aparecer en el maestro al cerrar esta ventana.
                    {report.summary.error > 0 &&
                      ` Las ${report.summary.error} filas con error quedan afuera: podés corregirlas y cargarlas después.`}
                    {report.summary.warning > 0 &&
                      ` ${report.summary.warning} entran sin actividades y no se van a poder programar hasta asignarles alguna.`}
                    {rowsToSend.length > AGENT_BULK_BATCH_SIZE &&
                      ` El envío va en tandas de ${AGENT_BULK_BATCH_SIZE} filas.`}
                  </p>
                  <div className="flex flex-wrap justify-end gap-2.5">
                    <Button type="button" variant="secondary" onClick={() => setConfirming(false)}>
                      Volver a revisar
                    </Button>
                    <Button type="button" onClick={handleConfirm}>
                      Confirmar carga
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2.5">
                  <Button
                    type="button"
                    onClick={() => setConfirming(true)}
                    disabled={rowsToSend.length === 0}
                  >
                    Cargar {rowsToSend.length} {rowsToSend.length === 1 ? "fila" : "filas"}
                  </Button>
                  {rowsToSend.length === 0 && (
                    <p className={`text-[12px] ${MUTED}`}>
                      Ninguna fila está en condiciones de cargarse: corregí las celdas marcadas.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
