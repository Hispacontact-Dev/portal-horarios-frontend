"use client";

import { EmptyState } from "@/components/ui/EmptyState";
import { useToast } from "@/lib/hooks/useToast";

import { CampaignSlotsForm } from "../components/campaigns/CampaignSlotsForm";
import { OpsPageHeader } from "../components/layout/OpsPageHeader";
import { OpsSkeleton } from "../components/shared/OpsSkeleton";
import { OpsToast } from "../components/shared/OpsToast";
import { useOpsPermissions } from "../hooks/useOpsPermissions";
import { useOpsCampaign } from "../store/OpsCampaignProvider";
import { useOpsData } from "../store/OpsDataProvider";
import type { Campaign } from "../types/campaign";
import { campaignSlotsSummary, valuesFromCampaign } from "../utils/campaignSlotsForm";
import { opsSectionByKey } from "../utils/sections";

/**
 * La jornada de una campaña ya resuelta: lo que hay guardado y, con permiso, el formulario.
 *
 * Va aparte de la vista para no custodiar un `Campaign | null` adentro, igual que `ActivitiesPanel`.
 */
interface CampaignSlotsPanelProps {
  campaign: Campaign;
  /** Si quien mira puede configurar: de eso depende que el formulario exista. */
  canWrite: boolean;
  onSaved: (campaign: Campaign) => void;
}

function CampaignSlotsPanel({ campaign, canWrite, onSaved }: CampaignSlotsPanelProps) {
  const summary = campaignSlotsSummary(valuesFromCampaign(campaign));

  return (
    <section className="panel anim-up px-[22px] py-5" style={{ animationDelay: ".1s" }}>
      <header className="mb-4">
        <h2 className="font-heading text-[15px] font-semibold uppercase tracking-[.04em]">
          Franjas horarias de {campaign.name}
        </h2>
        <p className="text-[12px] text-[var(--neutral-700)]">
          La jornada de la campaña y el tamaño de la franja con la que se programa. Hoy{" "}
          {campaign.operating_start}–{campaign.operating_end} cada {campaign.slot_minutes} minutos
          {summary !== null && (
            <>
              , {summary.slots} {summary.slots === 1 ? "franja" : "franjas"}
            </>
          )}
          . La programación y la cobertura de esta campaña se arman con esta jornada.
        </p>
      </header>

      {canWrite ? (
        // Se remonta al cambiar de campaña y al guardar: en el primer caso los valores tipeados son
        // de otra campaña y no se pueden arrastrar, y en el segundo el formulario tiene que arrancar
        // de lo que el backend confirmó y no de lo que se había dejado escrito.
        <CampaignSlotsForm
          key={`${campaign.id}:${campaign.updated_at ?? ""}`}
          campaign={campaign}
          onSaved={onSaved}
        />
      ) : (
        <p className="text-[13px] text-[var(--neutral-700)]">
          Las franjas las configura Planeación. Lo que se ve acá es la jornada con la que se arma la
          programación de esta campaña.
        </p>
      )}
    </section>
  );
}

/**
 * Las franjas horarias de la campaña activa (T-028).
 *
 * La campaña que se configura es la del selector de la cabecera (T-022) y no una que se elija acá:
 * todas las sub-pestañas del módulo trabajan sobre la misma, y dos selectores de campaña en la
 * pantalla preguntarían dos veces lo mismo.
 *
 * **La configuración vigente se muestra siempre y el formulario solo con permiso de escritura.** El
 * Líder consulta el módulo entero sin editar nada (matriz de T-008), y lo que necesita de esta
 * pantalla es saber con qué jornada se programa la campaña.
 *
 * Guardar cambia las columnas de la grilla de Programación, que las lee de `GET /programacion`
 * derivadas de esta misma campaña (T-051).
 */
export function CampanasView() {
  const section = opsSectionByKey("campanas");
  const { state: campaignsState, campaign, refresh } = useOpsCampaign();
  const { canWrite } = useOpsPermissions();
  const { dispatch } = useOpsData();
  const toast = useToast();

  function handleSaved(saved: Campaign) {
    // Vuelve a pedir el catálogo, que es lo que hace que la jornada nueva aparezca en la cabecera y
    // en el resto del módulo sin recargar la página. `refresh` y no `retry`: el catálogo no falló,
    // quedó viejo.
    refresh();
    // Las semanas ya leídas traen el horario viejo adentro: sin tirarlas, la grilla se dibujaría un
    // instante con las columnas anteriores.
    dispatch({ type: "cache/invalidate", campaignId: saved.id });
    toast.show(
      `Las franjas de ${saved.name} quedaron en ${saved.operating_start}–${saved.operating_end} cada ${saved.slot_minutes} min`,
    );
  }

  return (
    <div className="flex flex-col gap-[22px]">
      <OpsPageHeader section={section} />

      {/* Sin campaña activa no hay nada que configurar. El error de la lectura de campañas no se
          repite acá: lo muestra el selector de la cabecera, con su reintento, que es de quien es esa
          lectura (mismo criterio que Actividades y el maestro de agentes). */}
      {campaign === null ? (
        (campaignsState.status === "loading" || campaignsState.status === "empty") && (
          <section className="panel anim-up px-[22px] py-5" style={{ animationDelay: ".1s" }}>
            {campaignsState.status === "loading" ? (
              <OpsSkeleton rows={1} label="Cargando campañas…" />
            ) : (
              <EmptyState message="Todavía no hay campañas habilitadas. Las franjas horarias se configuran por campaña." />
            )}
          </section>
        )
      ) : (
        <CampaignSlotsPanel
          campaign={campaign}
          canWrite={canWrite("campanas")}
          onSaved={handleSaved}
        />
      )}

      {toast.message !== null && <OpsToast message={toast.message} />}
    </div>
  );
}
