"use client";

import { useMemo } from "react";

import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";

import { OpsPageHeader } from "../components/layout/OpsPageHeader";
import { RestMatrixTable } from "../components/rests/RestMatrixTable";
import { OpsSkeleton } from "../components/shared/OpsSkeleton";
import { WeekSelector } from "../components/shared/WeekSelector";
import { useAgents } from "../hooks/useAgents";
import { useWeekNavigation } from "../hooks/useWeekNavigation";
import { useWeekRests } from "../hooks/useWeekRests";
import { useOpsCampaign } from "../store/OpsCampaignProvider";
import type { IsoDate } from "../types/primitives";
import { agentsLabel, agree } from "../utils/format";
import { buildRestMatrix } from "../utils/restMatrix";
import { opsSectionByKey } from "../utils/sections";

/**
 * La vista semanal de descansos: quién descansa cada día de la semana (T-042).
 *
 * **Sí exige campaña**, igual que la matriz de turnos: `GET /descansos` la pide, y el maestro del que
 * salen las filas también. Los dos filtros que pide el desglose son los que el módulo ya tiene —la
 * campaña en la cabecera del layout y la semana en el selector—, así que no estrena controles
 * propios: dos selectores de campaña en la misma pantalla serían dos verdades que se contradicen.
 *
 * **Es de solo lectura.** Asignar el descanso es T-043, en lote T-044, moverlo o quitarlo T-045, y el
 * panel de agentes por día T-046. Esta pantalla muestra la semana y la cuenta, nada más.
 */
const WEEK_RANGE = 8;

const MUTED_CLASS = "text-[12px] text-[var(--neutral-700)]";
const NOTICE_CLASS =
  "border border-[var(--divider)] bg-[var(--accent-100)] px-3 py-2 text-[12px] text-[var(--text)]";

interface RestsPanelProps {
  campaignId: string;
  weekStart: IsoDate;
}

/**
 * El panel que de verdad pide los datos.
 *
 * Se monta recién con campaña y semana resueltas, así que los hooks nunca arrancan con una clave a
 * medio armar. Mismo recurso que `MatrixPanel` en la matriz de turnos.
 */
function RestsPanel({ campaignId, weekStart }: RestsPanelProps) {
  const rests = useWeekRests(campaignId, weekStart);
  // El maestro de la campaña: de acá salen las filas y los nombres, que la respuesta de descansos no
  // trae (viaja con ids). Solo los activos: a quien está de baja no se le reparte la rotación.
  const agents = useAgents({ campaignId, status: "active" });

  const agentList = agents.state.data;

  const matrix = useMemo(
    () =>
      rests.rests === null || agentList === null
        ? null
        : buildRestMatrix(weekStart, agentList, rests.rests),
    [weekStart, agentList, rests.rests],
  );

  if (agents.state.status === "error") {
    // Sin maestro no hay filas ni nombres: a diferencia de la matriz de turnos, acá no es una columna
    // que se pierde sino la tabla entera, así que se dice y se ofrece reintentar.
    return <ErrorState message={agents.state.error.message} onRetry={agents.retry} />;
  }

  if (rests.error !== null) {
    return <ErrorState message={rests.error.message} onRetry={rests.reload} />;
  }

  if (matrix === null) {
    return <OpsSkeleton rows={8} label="Cargando los descansos de la semana…" />;
  }

  if (matrix.rows.length === 0) {
    return <EmptyState message="La campaña no tiene agentes activos." />;
  }

  return (
    <div className="flex flex-col gap-3">
      <header className="flex flex-col gap-1">
        <h2 className="font-heading text-[15px] font-semibold uppercase tracking-[.04em]">
          Descansos de la semana
        </h2>
        {/* `role="status"`: los conteos cambian al pasar de una semana a otra sin que nadie los pida. */}
        <p className={MUTED_CLASS} role="status">
          {`${agentsLabel(matrix.rows.length)} ${agree(matrix.rows.length, "activo", "activos")} · ` +
            `${matrix.total} ${agree(matrix.total, "descanso repartido", "descansos repartidos")}`}
          {matrix.agentsWithoutRest === 0
            ? " · todos tienen al menos uno"
            : ` · ${agentsLabel(matrix.agentsWithoutRest)} sin ninguno`}
          .
        </p>
        {/* El límite del contrato, dicho donde se nota: el descanso se registra con un estado de
            programación, pero la consulta semanal devuelve solo los agentes de cada día. */}
        <p className={MUTED_CLASS}>
          La semana dice quién descansa cada día, no con qué estado quedó registrado: la consulta
          devuelve los agentes de cada día y no el estado de cada descanso, así que un descanso
          semanal y unas vacaciones se ven igual.
        </p>
      </header>

      {/* El descanso de alguien que ya no está en el maestro: se dice en vez de descartarlo, porque
          si no el conteo de la columna hablaría de menos gente de la que descansa ese día. */}
      {matrix.unknownAgentRests > 0 && (
        <p className={NOTICE_CLASS} role="status">
          {`${matrix.unknownAgentRests} ${agree(
            matrix.unknownAgentRests,
            "descanso de la semana es de un agente que no está",
            "descansos de la semana son de agentes que no están",
          )} entre los activos de la campaña —una baja posterior a la asignación—, así que no ${agree(
            matrix.unknownAgentRests,
            "aparece",
            "aparecen",
          )} en la tabla ni en el conteo de los días.`}
        </p>
      )}

      {/* Nueve columnas no entran a ancho de laptop: la tabla se desplaza en vez de desbordar el
          panel. Mismo recurso que la matriz de turnos y el maestro de agentes. */}
      <div className="overflow-x-auto">
        <RestMatrixTable matrix={matrix} />
      </div>
    </div>
  );
}

export function DescansosView() {
  const section = opsSectionByKey("descansos");
  const { campaign } = useOpsCampaign();
  const week = useWeekNavigation({ range: WEEK_RANGE });

  return (
    <div className="flex flex-col gap-[22px]">
      <OpsPageHeader section={section} />

      <section className="panel anim-up px-[22px] py-5" style={{ animationDelay: ".1s" }}>
        <WeekSelector navigation={week} />
      </section>

      <section className="panel anim-up px-[22px] py-5" style={{ animationDelay: ".15s" }}>
        {campaign === null ? (
          <EmptyState message="Elegí una campaña para ver sus descansos de la semana." />
        ) : week.weekStart === null ? (
          <OpsSkeleton rows={8} label="Resolviendo la semana…" />
        ) : (
          /* `key` por campaña: al cambiarla, el panel se vuelve a montar en vez de reusar las dos
             lecturas. `useAsyncResource` conserva los datos de la clave anterior mientras pide la
             nueva, y acá son **dos** lecturas que pueden llegar desfasadas: con el maestro nuevo ya
             en mano y los descansos todavía de la campaña anterior, la tabla mostraría un instante
             con todas las celdas vacías y un aviso de descansos "de agentes dados de baja" que en
             realidad son de la otra campaña. La semana no necesita esto: la comprueban los dos hooks
             contra su lunes. */
          <RestsPanel key={campaign.id} campaignId={campaign.id} weekStart={week.weekStart} />
        )}
      </section>
    </div>
  );
}
