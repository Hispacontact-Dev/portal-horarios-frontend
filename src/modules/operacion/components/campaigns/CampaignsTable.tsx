"use client";

import { Table, Th, TheadRow } from "@/components/ui/Table";
import { cn } from "@/lib/utils/cn";

import type { Campaign } from "../../types/campaign";
import { campaignSlotsSummary, valuesFromCampaign } from "../../utils/campaignSlotsForm";

/**
 * Las campañas con la jornada con la que se programa cada una (T-028).
 *
 * Todas a la vez y no solo la activa: compararlas no tiene que pedir ir cambiando el selector. Tocar el
 * nombre la deja activa para el resto del módulo.
 */
interface CampaignsTableProps {
  campaigns: readonly Campaign[];
  activeId: string;
  onActivate: (campaignId: string) => void;
  /** Sin esto la tabla es de solo consulta. */
  onEdit?: (campaign: Campaign) => void;
}

const CELL = "px-3 py-2";

export function CampaignsTable({ campaigns, activeId, onActivate, onEdit }: CampaignsTableProps) {
  return (
    <Table>
      <thead>
        <TheadRow>
          <Th>Campaña</Th>
          <Th>Horario</Th>
          <Th>Franja</Th>
          <Th className="text-right">Franjas por día</Th>
          {onEdit !== undefined && <Th className="w-[160px]">Acciones</Th>}
        </TheadRow>
      </thead>
      <tbody>
        {campaigns.map((campaign) => {
          const isActive = campaign.id === activeId;
          const summary = campaignSlotsSummary(valuesFromCampaign(campaign));
          return (
            <tr
              key={campaign.id}
              className={cn(
                "border-b border-[var(--divider)]",
                isActive && "bg-[var(--accent-100)]",
              )}
            >
              <td className={`${CELL} font-medium`}>
                <button
                  type="button"
                  aria-pressed={isActive}
                  title={isActive ? "Es la que se está mirando" : "Mirar esta campaña"}
                  onClick={() => onActivate(campaign.id)}
                  className="text-left hover:underline"
                >
                  {campaign.name}
                </button>
              </td>
              <td className={`${CELL} tabular-nums`}>
                {campaign.operating_start}–{campaign.operating_end}
              </td>
              <td className={`${CELL} tabular-nums`}>{campaign.slot_minutes} min</td>
              <td className={`${CELL} text-right tabular-nums`}>{summary?.slots ?? "—"}</td>
              {onEdit !== undefined && (
                <td className={CELL}>
                  <button
                    type="button"
                    onClick={() => onEdit(campaign)}
                    aria-label={`Cambiar el horario de ${campaign.name}`}
                    className="text-[13px] font-medium text-[var(--accent-700)] hover:underline"
                  >
                    Cambiar horario
                  </button>
                </td>
              )}
            </tr>
          );
        })}
      </tbody>
    </Table>
  );
}
