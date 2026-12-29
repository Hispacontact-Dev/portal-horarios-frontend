"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type ReactNode,
} from "react";

import type { AsyncResourceState } from "@/lib/hooks/useAsyncResource";

import { useCampaigns } from "../hooks/useCampaigns";
import { useOpsPermissions } from "../hooks/useOpsPermissions";
import type { Campaign } from "../types/campaign";
import { opsSectionOfPath, sectionUsesCampaign } from "../utils/sections";

/** El parámetro de la URL que lleva la campaña elegida. En español, como todas las rutas. */
export const CAMPAIGN_PARAM = "campana";

/**
 * Los filtros que no sobreviven a un cambio de campaña.
 *
 * Hoy es uno solo: la actividad pertenece a una campaña (no hay actividad sin campaña), así que la
 * elegida no existe en la siguiente y dejaría la lista vacía con el control en blanco. Lo que vale
 * en cualquier campaña —el estado, la búsqueda, la semana elegida— sigue puesto. La lista está acá
 * y no repartida por las vistas para que una sub-pestaña nueva no tenga que acordarse de limpiar.
 */
const CAMPAIGN_DEPENDENT_PARAMS = ["actividad"] as const;

// Identidad estable mientras no hay catálogo: un `[]` nuevo por render invalidaría los `useMemo`
// de quien lo consume.
const NO_CAMPAIGNS: readonly Campaign[] = [];

export interface OpsCampaignContextValue {
  /** El catálogo habilitado, vacío mientras la lectura viaja o si falló. */
  campaigns: readonly Campaign[];
  /** El estado crudo de la lectura, para que el selector muestre carga, error o vacío de verdad. */
  state: AsyncResourceState<Campaign[]>;
  retry: () => void;
  /**
   * Vuelve a pedir el catálogo esté como esté, para después de guardar una campaña (T-028).
   *
   * Es distinto de `retry`, que solo dispara desde el estado de error: acá el catálogo no falló,
   * quedó viejo. De esto depende que el rango nuevo aparezca en la cabecera y en la programación sin
   * recargar la página.
   */
  refresh: () => void;
  /**
   * La campaña activa, ya resuelta contra el catálogo. `null` mientras no hay catálogo.
   *
   * Resuelta y no cruda: la elección de la URL puede nombrar una campaña que no está —un enlace
   * viejo, una deshabilitada entre dos cargas—, y quien consume datos necesita un id que exista.
   */
  campaign: Campaign | null;
  setCampaign: (campaignId: string) => void;
  /**
   * Si esta sub-pestaña trabaja sobre una campaña. En `false` no se pidió el catálogo y no hay
   * nada que elegir: el selector no se muestra.
   */
  isScoped: boolean;
}

const OpsCampaignContext = createContext<OpsCampaignContextValue | null>(null);

/**
 * La campaña activa del módulo, montada una sola vez en el layout de `/operacion` (T-022).
 *
 * Vive arriba de las sub-pestañas porque el objetivo de la tarea es que todas trabajen sobre la
 * misma campaña: antes cada vista elegía la suya —Agentes en la URL, Programación en un `useState`
 * local—, así que cambiarla en una no significaba nada en la otra.
 *
 * **La URL es la única persistencia.** Lo único que este frontend guarda por su cuenta es la sesión
 * (`AGENTS.md`), y el backend no expone preferencias de usuario, así que "persistir la elección" se
 * cumple con `?campana=<id>`: recargar la conserva y el enlace es compartible. Recordarla entre
 * visitas, sin query en la URL, queda pendiente de un endpoint que todavía no existe.
 */
export function OpsCampaignProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { canRead } = useOpsPermissions();

  const section = opsSectionOfPath(pathname);
  // Las dos condiciones hacen falta. La del permiso evita el 403 de quien escribe a mano la URL de
  // una sub-pestaña que no es suya: el guard de acceso ya muestra el estado y el catálogo no cambia
  // nada ahí.
  const isScoped =
    section !== null && sectionUsesCampaign(section.key) && canRead(section.key);

  const { state, retry, refresh } = useCampaigns(isScoped);
  const campaigns = state.status === "success" ? state.data : NO_CAMPAIGNS;

  const chosenId = searchParams.get(CAMPAIGN_PARAM);
  // Sin elección en la URL, la primera del catálogo: la pantalla carga con datos desde el arranque
  // en vez de pedir un clic para mostrar algo. El valor por omisión no se escribe en la URL, mismo
  // criterio que los filtros de `useAgentsFilters`.
  const campaign = campaigns.find((it) => it.id === chosenId) ?? campaigns[0] ?? null;

  const params = searchParams.toString();
  // Los params vigentes en una referencia y no en la clausura: mantiene estable `setCampaign` y
  // hace que la escritura se sume a lo que haya en la URL en vez de pisarlo con una copia vieja.
  const paramsRef = useRef(params);
  useEffect(() => {
    paramsRef.current = params;
  }, [params]);

  const setCampaign = useCallback(
    (campaignId: string) => {
      const next = new URLSearchParams(paramsRef.current);
      next.set(CAMPAIGN_PARAM, campaignId);
      for (const key of CAMPAIGN_DEPENDENT_PARAMS) next.delete(key);
      const query = next.toString();
      // `replace` y sin scroll, como el resto de los filtros del módulo: mover el alcance de la
      // consulta no es navegar, y llenar el historial obligaría a apretar "atrás" diez veces.
      router.replace(`${pathname}?${query}`, { scroll: false });
    },
    [pathname, router],
  );

  // La elección de la URL quedó vieja: nombra una campaña que el catálogo no tiene. Se corrige a la
  // campaña efectiva en vez de dejar la URL mintiendo sobre lo que se está mirando. Solo con
  // catálogo cargado: mientras la lectura viaja no se toca nada.
  const staleChoice = chosenId !== null && campaign !== null && campaign.id !== chosenId;
  useEffect(() => {
    if (!staleChoice || campaign === null) return;
    setCampaign(campaign.id);
  }, [staleChoice, campaign, setCampaign]);

  const value = useMemo<OpsCampaignContextValue>(
    () => ({ campaigns, state, retry, refresh, campaign, setCampaign, isScoped }),
    [campaigns, state, retry, refresh, campaign, setCampaign, isScoped],
  );

  return <OpsCampaignContext.Provider value={value}>{children}</OpsCampaignContext.Provider>;
}

export function useOpsCampaign(): OpsCampaignContextValue {
  const value = useContext(OpsCampaignContext);
  if (value === null) {
    throw new Error("useOpsCampaign se usó fuera de OpsCampaignProvider (layout de /operacion)");
  }
  return value;
}
