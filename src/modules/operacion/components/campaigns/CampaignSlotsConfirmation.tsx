"use client";

import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/ErrorState";

import type { Campaign } from "../../types/campaign";
import {
  campaignSlotsSummary,
  type CampaignSlotsFormValues,
  type CampaignSlotsImpact,
} from "../../utils/campaignSlotsForm";

/**
 * Lo que el cambio de franjas arrastra, antes de guardarlo (T-028, ítem 3 del desglose).
 *
 * **Advierte, no bloquea.** Quien está mirando la pantalla es quien sabe si la jornada de la
 * campaña cambió de verdad; lo que no puede pasar es que se entere después, al no poder guardar una
 * semana.
 *
 * **No dice cuántas semanas hay programadas ni cuáles**, y no es un olvido: no existe endpoint que
 * las liste —`GET /semanas` y `GET /programacion` exigen un lunes concreto—, así que afirmarlo sería
 * inventarlo. Lo que sí se afirma es la consecuencia, que es verificable contra el backend: los
 * tramos se validan al guardar y no al leer, así que un tramo que quede fuera de la grilla se
 * sigue mostrando y hace fallar con 422 el próximo guardado de ese día.
 */
interface CampaignSlotsConfirmationProps {
  /** La campaña como está guardada hoy: es contra esto que se describe el cambio. */
  campaign: Campaign;
  /** Los valores que se guardarían. */
  values: CampaignSlotsFormValues;
  impact: CampaignSlotsImpact;
  /** El error del envío, para que el aviso siga abierto y se pueda reintentar. */
  errorMessage: string | null;
  isSubmitting: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

const TEXT_CLASS = "text-[13px] text-[var(--text)]";
const MUTED_CLASS = "text-[12px] text-[var(--neutral-700)]";

function formatConfig(start: string, end: string, slotMinutes: number): string {
  return `${start}–${end} cada ${slotMinutes} min`;
}

export function CampaignSlotsConfirmation({
  campaign,
  values,
  impact,
  errorMessage,
  isSubmitting,
  onConfirm,
  onCancel,
}: CampaignSlotsConfirmationProps) {
  const summary = campaignSlotsSummary(values);
  const isSafe = !impact.narrowsRange && !impact.movesGrid;

  return (
    <div className="flex flex-col gap-4">
      {/* Un 403, un 404 de la campaña que otra persona deshabilitó mientras tanto, o una caída de
          red: se muestra acá y el aviso sigue abierto, así el cambio se puede reintentar. */}
      {errorMessage !== null && <ErrorState message={errorMessage} />}

      <div className={`flex flex-col gap-2 ${TEXT_CLASS}`}>
        <p>
          La jornada de <strong>{campaign.name}</strong> pasa de{" "}
          {formatConfig(campaign.operating_start, campaign.operating_end, campaign.slot_minutes)} a{" "}
          <strong>
            {formatConfig(values.operating_start, values.operating_end, values.slot_minutes)}
          </strong>
          {summary !== null && (
            <>
              {" "}
              y la grilla queda con {summary.slots} {summary.slots === 1 ? "franja" : "franjas"}
            </>
          )}
          .
        </p>

        {impact.narrowsRange && (
          <p>
            El rango se recorta: los tramos ya guardados que queden fuera del horario nuevo{" "}
            <strong>se siguen viendo pero no se pueden volver a guardar</strong>, porque dejan de
            tener columna donde caer.
          </p>
        )}

        {impact.movesGrid && (
          <p>
            Los bordes de las franjas se corren: los tramos que empezaban o terminaban justo en un
            borde del horario anterior pueden quedar <strong>desalineados</strong>, y el próximo
            guardado de ese día va a ser rechazado hasta que se corrijan.
          </p>
        )}

        {/* Lo único que se puede afirmar: la comparación es entre las dos configuraciones, no contra
            los tramos guardados, que esta pantalla no lee. Un tramo que ya estaba desalineado por un
            cambio anterior sigue estándolo, y decir "ninguno queda fuera" lo negaría. */}
        {isSafe && (
          <p className={MUTED_CLASS}>
            El cambio solo amplía la jornada y mantiene los bordes de franja actuales.
          </p>
        )}

        {summary !== null && summary.leftoverMinutes > 0 && (
          <p className={MUTED_CLASS}>
            Los últimos {summary.leftoverMinutes} minutos no completan una franja y quedan fuera de
            la grilla: no se van a poder programar.
          </p>
        )}

        {/* Dice dónde mirar y nada más, como el aviso de la edición de un agente: reacomodar celdas
            es la grilla (BL-06), que todavía no existe. */}
        <p className={MUTED_CLASS}>
          Lo ya programado <strong>no se borra ni se reacomoda</strong>: revisá las semanas afectadas
          en Programación.
        </p>
      </div>

      <div className="flex items-center justify-end gap-2.5 border-t border-[var(--divider)] pt-4">
        <Button type="button" variant="secondary" onClick={onCancel} disabled={isSubmitting}>
          Volver
        </Button>
        <Button type="button" onClick={onConfirm} disabled={isSubmitting}>
          {isSubmitting ? "Guardando…" : "Guardar franjas"}
        </Button>
      </div>
    </div>
  );
}
