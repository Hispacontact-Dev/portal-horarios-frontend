"use client";

import { useId, useState } from "react";

import { EmptyState } from "@/components/ui/EmptyState";
import { useToast } from "@/lib/hooks/useToast";

import { CampaignSlotsForm } from "../components/campaigns/CampaignSlotsForm";
import { CampaignsTable } from "../components/campaigns/CampaignsTable";
import { OpsPageHeader } from "../components/layout/OpsPageHeader";
import { OpsModal } from "../components/shared/OpsModal";
import { OpsSkeleton } from "../components/shared/OpsSkeleton";
import { OpsToast } from "../components/shared/OpsToast";
import { useOpsPermissions } from "../hooks/useOpsPermissions";
import { useOpsCampaign } from "../store/OpsCampaignProvider";
import { useOpsData } from "../store/OpsDataProvider";
import type { Campaign } from "../types/campaign";
import { opsSectionByKey } from "../utils/sections";

/**
 * Las campañas y la jornada con la que se programa cada una (T-028).
 *
 * El Líder la consulta sin editar (matriz de T-008). Guardar cambia las columnas de la grilla de
 * Programación, que las lee de `GET /programacion` derivadas de la campaña (T-051).
 */
export function CampanasView() {
  const section = opsSectionByKey("campanas");
  const { state: campaignsState, campaigns, campaign, setCampaign, refresh } = useOpsCampaign();
  const { canWrite } = useOpsPermissions();
  const { dispatch } = useOpsData();
  const toast = useToast();
  const [editing, setEditing] = useState<Campaign | null>(null);
  const titleId = useId();

  function handleSaved(saved: Campaign) {
    setEditing(null);
    // Vuelve a pedir el catálogo, que es lo que hace que la jornada nueva aparezca en la cabecera y
    // en el resto del módulo sin recargar la página. `refresh` y no `retry`: el catálogo no falló,
    // quedó viejo.
    refresh();
    // Las semanas ya leídas traen el horario viejo adentro: sin tirarlas, la grilla se dibujaría un
    // instante con las columnas anteriores.
    dispatch({ type: "cache/invalidate", campaignId: saved.id });
    toast.show(
      `${saved.name} queda en ${saved.operating_start}–${saved.operating_end} cada ${saved.slot_minutes} min`,
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <OpsPageHeader section={section} />

      {/* Sin campaña activa no hay nada que configurar. El error de la lectura de campañas no se
          repite acá: lo muestra el selector de la cabecera, con su reintento, que es de quien es esa
          lectura (mismo criterio que Actividades y el maestro de agentes). */}
      {campaign === null ? (
        (campaignsState.status === "loading" || campaignsState.status === "empty") && (
          <div>
            {campaignsState.status === "loading" ? (
              <OpsSkeleton rows={2} label="Cargando campañas…" />
            ) : (
              <EmptyState message="Todavía no hay campañas habilitadas." />
            )}
          </div>
        )
      ) : (
        <div className="overflow-x-auto">
          <CampaignsTable
            campaigns={campaigns}
            activeId={campaign.id}
            onActivate={setCampaign}
            {...(canWrite("campanas") ? { onEdit: setEditing } : {})}
          />
        </div>
      )}

      <OpsModal isOpen={editing !== null} onClose={() => setEditing(null)}>
        {editing !== null && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            className="panel w-[min(92vw,560px)] bg-[var(--bg)] px-[22px] py-5"
          >
            <h2
              id={titleId}
              className="font-heading mb-4 text-[22px] font-semibold uppercase leading-none"
            >
              Horario de {editing.name}
            </h2>
            <CampaignSlotsForm
              campaign={editing}
              onSaved={handleSaved}
              onCancel={() => setEditing(null)}
            />
          </div>
        )}
      </OpsModal>

      {toast.message !== null && <OpsToast message={toast.message} />}
    </div>
  );
}
