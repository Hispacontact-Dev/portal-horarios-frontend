"use client";

import { ErrorState } from "@/components/ui/ErrorState";
import { Select } from "@/components/ui/Select";

import { useOpsCampaign } from "../../store/OpsCampaignProvider";
import { OpsSkeleton } from "../shared/OpsSkeleton";

/**
 * El selector de campaña del módulo (T-022).
 *
 * Está en la cabecera y no en cada sub-pestaña porque la campaña es el alcance del módulo entero:
 * moverla acá es lo que hace que Agentes, Programación y lo que venga trabajen sobre la misma sin
 * que haya que volver a elegirla en cada pantalla.
 *
 * No decide nada: lee la campaña activa del contexto y avisa cuando cambia. Resolverla contra el
 * catálogo, escribirla en la URL y soltar los filtros dependientes es de `OpsCampaignProvider`.
 */
export function OpsCampaignSelector() {
  const { campaigns, state, retry, campaign, setCampaign, isScoped } = useOpsCampaign();

  // La sub-pestaña no trabaja sobre una campaña —`mi-horario`, el portal del agente— o el rol no la
  // puede leer: no hay catálogo pedido ni nada que elegir.
  if (!isScoped) return null;

  return (
    <section
      aria-label="Campaña activa"
      className="anim-up flex min-h-[38px] flex-wrap items-center gap-3"
    >
      {state.status === "loading" && (
        <OpsSkeleton rows={1} label="Cargando campañas…" className="w-[240px]" />
      )}

      {state.status === "error" && <ErrorState message={state.error.message} onRetry={retry} />}

      {/* Sin campañas habilitadas no se ofrece un combo vacío: se dice por qué no hay nada que
          elegir. El catálogo lo administra Planeación en Actividades, no este control. */}
      {state.status === "empty" && (
        <p className="text-[13px] text-[var(--neutral-700)]">
          Todavía no hay campañas habilitadas. El módulo trabaja por campaña.
        </p>
      )}

      {campaign !== null && (
        <label className="flex items-center gap-2.5 text-[13px] text-[var(--text)]">
          <span className="text-[11px] uppercase tracking-[.12em] text-[var(--neutral-700)]">
            Campaña
          </span>
          <Select
            value={campaign.id}
            onChange={(event) => setCampaign(event.target.value)}
            className="min-w-[220px]"
          >
            {campaigns.map((it) => (
              <option key={it.id} value={it.id}>
                {it.name}
              </option>
            ))}
          </Select>
        </label>
      )}
    </section>
  );
}
