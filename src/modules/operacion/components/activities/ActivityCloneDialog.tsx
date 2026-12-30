"use client";

import { useId, useState } from "react";

import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/ErrorState";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";

import {
  useActivityClone,
  type ActivityCloneOutcome,
  type CloneSource,
} from "../../hooks/useActivityClone";
import { opsCellVisual } from "../../theme/cell";
import type { Activity } from "../../types/activity";
import type { Campaign } from "../../types/campaign";
import type { CloneOmission } from "../../utils/activityClone";
import { ActivityChip } from "../shared/ActivityChip";

/**
 * Arrancar el catálogo de una campaña desde la plantilla inicial o copiándolo de otra campaña
 * (T-030, puntos 2 y 3 del desglose).
 *
 * **Nada se escribe hasta confirmar.** Elegir un origen es una lectura; lo que se ve es exactamente
 * lo que se va a crear, con el mismo chip de color que después pinta la grilla, y lo que no se va a
 * crear con su motivo. Esa es la vista previa que la tarea pide, y es lo que hace que copiar sobre
 * una campaña que ya tiene actividades no sea una apuesta.
 *
 * El hook de la escritura vive acá adentro, como en el resto de los diálogos del módulo: el `Modal`
 * no renderiza nada cerrado, así que cerrar y volver a abrir deja atrás el intento anterior sin
 * tener que limpiarlo.
 */
interface ActivityCloneDialogProps {
  /** La campaña que recibe el catálogo: la activa del módulo. */
  campaign: Campaign;
  /** El catálogo que ya tiene, para saber qué nombres están tomados. */
  activities: readonly Activity[];
  /** Las campañas entre las que se puede elegir un origen. Incluye la activa, que se descarta acá. */
  campaigns: readonly Campaign[];
  /**
   * Se llama apenas la copia termina, con lo que haya quedado.
   *
   * No es el cierre: lo creado ya está, y refrescar el catálogo recién al salir lo perdería cada vez
   * que alguien cierre con Escape o con un clic en el fondo.
   */
  onApplied: (outcome: ActivityCloneOutcome) => void;
  onClose: () => void;
}

const LABEL_CLASS = "flex flex-col gap-1.5 text-[13px] text-[var(--text)]";
const HINT_CLASS = "text-[12px] text-[var(--neutral-700)]";

const TEMPLATE_VALUE = "template";

const OMISSION_TEXT: Record<CloneOmission["reason"], string> = {
  existing: "ya existe en esta campaña",
  repeated: "viene repetida en el origen",
};

export function ActivityCloneDialog({
  campaign,
  activities,
  campaigns,
  onApplied,
  onClose,
}: ActivityCloneDialogProps) {
  const baseId = useId();
  const titleId = `${baseId}-title`;
  const sourceId = `${baseId}-source`;

  // El origen arranca sin elegir: abrir el diálogo no tiene por qué pedir una lectura que quizá no
  // es la que se quería.
  const [source, setSource] = useState<CloneSource | null>(null);

  const clone = useActivityClone(campaign.id, activities, source, onApplied);

  // La campaña activa no puede ser su propio origen: copiarse a sí misma omitiría todo por nombre
  // repetido. Las deshabilitadas tampoco se ofrecen, igual que en el resto del módulo.
  const sources = campaigns.filter((it) => it.id !== campaign.id && it.is_enabled);

  function handleSourceChange(value: string) {
    if (value === "") {
      setSource(null);
      return;
    }
    if (value === TEMPLATE_VALUE) {
      setSource({ kind: "template" });
      return;
    }
    const chosen = sources.find((it) => it.id === value);
    setSource(chosen === undefined ? null : { kind: "campaign", campaign: chosen });
  }

  const sourceValue =
    source === null ? "" : source.kind === "template" ? TEMPLATE_VALUE : source.campaign.id;

  const plan = clone.plan;
  const outcome = clone.outcome;

  /**
   * El nombre de la actividad que viajaba en esa fila.
   *
   * El backend señala la fila por número, que es lo único que puede hacer con una fila que no llegó
   * a tener `id`; quien mira la pantalla vio nombres, no números, así que se cruza contra el plan que
   * se mandó. Cae en el número si el plan ya no está, que no debería pasar mientras el diálogo siga
   * montado.
   */
  function skippedName(rowNumber: number): string {
    const row = plan?.rows.find((it) => it.row_number === rowNumber);
    return row === undefined ? `Fila ${rowNumber}` : row.name;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="panel max-h-[85vh] w-[min(92vw,560px)] overflow-y-auto bg-[var(--bg)] px-[22px] py-5"
    >
      <h2 id={titleId} className="font-heading text-[22px] font-semibold uppercase leading-none">
        {outcome === null
          ? "Copiar catálogo"
          : outcome.created.length === 0
            ? "No se copió nada"
            : "Catálogo copiado"}
      </h2>

      {outcome === null ? (
        <div className="mt-4 flex flex-col gap-4">
          <p className={HINT_CLASS}>
            Las actividades se crean en {campaign.name}, en el orden en que se ven acá y después de
            las que ya tenga. Se pueden editar una por una cuando estén.
          </p>

          {/* El error del lote: nada quedó creado y la vista previa sigue a la vista para
              reintentar. */}
          {clone.error !== null && <ErrorState message={clone.error.message} />}

          <label className={LABEL_CLASS} htmlFor={sourceId}>
            Copiar desde
            <Select
              id={sourceId}
              value={sourceValue}
              onChange={(event) => handleSourceChange(event.target.value)}
              disabled={clone.isSubmitting}
            >
              <option value="">Elegí un origen…</option>
              <option value={TEMPLATE_VALUE}>Plantilla inicial</option>
              {sources.map((it) => (
                <option key={it.id} value={it.id}>
                  {it.name}
                </option>
              ))}
            </Select>
          </label>

          {source === null && (
            <p className={HINT_CLASS}>
              La plantilla inicial trae las actividades con las que arranca una campaña nueva. Copiar
              desde otra campaña trae su catálogo activo con los mismos colores.
            </p>
          )}

          {clone.isLoadingSource && <p className={HINT_CLASS}>Leyendo el origen…</p>}

          {clone.sourceError !== null && (
            <ErrorState message={clone.sourceError.message} onRetry={clone.retrySource} />
          )}

          {plan !== null && (
            <>
              <div className="flex flex-col gap-2">
                <span className="text-[13px] text-[var(--text)]">
                  {plan.rows.length === 0
                    ? "No hay nada para crear"
                    : plan.rows.length === 1
                      ? "Se va a crear 1 actividad"
                      : `Se van a crear ${plan.rows.length} actividades`}
                </span>
                {plan.rows.length > 0 && (
                  <ul className="flex flex-wrap gap-1.5">
                    {plan.rows.map((row) => (
                      <li key={row.row_number}>
                        <ActivityChip
                          label={row.name}
                          visual={opsCellVisual({ kind: "activity", color: row.color })}
                          size="legend"
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Lo que no se va a crear, con el motivo: es la mitad de la vista previa que evita la
                  sorpresa de "copié y no aparecieron todas". */}
              {plan.omissions.length > 0 && (
                <div className="flex flex-col gap-1 border-l-2 border-[var(--accent)] pl-3">
                  <span className="text-[13px] text-[var(--text)]">
                    {plan.omissions.length === 1
                      ? "Se omite 1 actividad:"
                      : `Se omiten ${plan.omissions.length} actividades:`}
                  </span>
                  <ul className={`flex flex-col gap-0.5 ${HINT_CLASS}`}>
                    {plan.omissions.map((omission, index) => (
                      <li key={`${index}:${omission.name}`}>
                        <span className="font-medium">{omission.name}</span>:{" "}
                        {OMISSION_TEXT[omission.reason]}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Solo con una campaña de origen: la plantilla no tiene jornada que copiar. */}
              {clone.slotsPreview !== null && (
                <div className="flex flex-col gap-1.5 border-t border-[var(--divider)] pt-4">
                  <div className="flex items-center gap-2.5">
                    <Switch
                      checked={clone.includeSlots}
                      label="Copiar también las franjas horarias"
                      onChange={() => clone.setIncludeSlots(!clone.includeSlots)}
                      disabled={clone.isSubmitting}
                    />
                    <span className="text-[13px] text-[var(--text)]">
                      Copiar también las franjas horarias
                    </span>
                  </div>
                  <span className={HINT_CLASS}>
                    {clone.includeSlots ? (
                      <>
                        La jornada de {campaign.name} pasa de {campaign.operating_start}–
                        {campaign.operating_end} cada {campaign.slot_minutes} minutos a{" "}
                        {clone.slotsPreview.operating_start}–{clone.slotsPreview.operating_end} cada{" "}
                        {clone.slotsPreview.slot_minutes} minutos. Con esa jornada se arman su
                        programación y su cobertura.
                      </>
                    ) : (
                      <>
                        {campaign.name} conserva su jornada de {campaign.operating_start}–
                        {campaign.operating_end} cada {campaign.slot_minutes} minutos.
                      </>
                    )}
                  </span>
                </div>
              )}
            </>
          )}

          <div className="flex items-center justify-end gap-2.5 border-t border-[var(--divider)] pt-4">
            <Button type="button" variant="secondary" onClick={onClose} disabled={clone.isSubmitting}>
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={clone.submit}
              disabled={clone.isSubmitting || plan === null || plan.rows.length === 0}
            >
              {clone.isSubmitting ? "Copiando…" : "Copiar catálogo"}
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-4 flex flex-col gap-4">
          <div className="flex flex-col gap-2 text-[13px] text-[var(--text)]">
            {/* Cero creadas no es un éxito con un número adentro: se dice que no entró ninguna, y
                el detalle de abajo explica por qué. */}
            {outcome.created.length === 0 ? (
              <p>No se creó ninguna actividad en {campaign.name}.</p>
            ) : (
              <p>
                {outcome.created.length === 1
                  ? "Se creó 1 actividad"
                  : `Se crearon ${outcome.created.length} actividades`}{" "}
                en {campaign.name}.
              </p>
            )}

            {/* Lo que el backend saltó: puede no coincidir con lo que la vista previa anticipó si el
                catálogo cambió desde otra pestaña mientras tanto. */}
            {outcome.skipped.length > 0 && (
              <div className="flex flex-col gap-1 border-l-2 border-[var(--accent)] pl-3">
                <span>
                  {outcome.skipped.length === 1
                    ? "El servidor saltó 1 fila:"
                    : `El servidor saltó ${outcome.skipped.length} filas:`}
                </span>
                <ul className={`flex flex-col gap-0.5 ${HINT_CLASS}`}>
                  {outcome.skipped.map((skipped) => (
                    <li key={skipped.row_number}>
                      <span className="font-medium">{skippedName(skipped.row_number)}</span>:{" "}
                      {skipped.reason}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {outcome.slotsCopied && <p>Las franjas horarias quedaron copiadas.</p>}

            {/* El lote entró y la jornada no: se dice, porque lo creado no se deshace y la jornada se
                configura aparte. */}
            {outcome.slotsError !== null && (
              <p className="text-[var(--accent-800)]">
                Las actividades quedaron creadas, pero las franjas no se pudieron copiar:{" "}
                {outcome.slotsError.message}. Se configuran en la pestaña Campañas.
              </p>
            )}
          </div>

          <div className="flex items-center justify-end border-t border-[var(--divider)] pt-4">
            {/* Solo cierra: el catálogo ya se refrescó cuando la copia terminó, no al salir. */}
            <Button type="button" onClick={onClose}>
              Ver el catálogo
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
