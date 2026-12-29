"use client";

import { useMemo } from "react";

import { opsCellVisual } from "../../theme/cell";
import type { Activity } from "../../types/activity";
import { ActivityChip } from "../shared/ActivityChip";
import { OpsSkeleton } from "../shared/OpsSkeleton";

/**
 * Las actividades que el agente va a poder realizar, elegidas del catálogo de su campaña (T-015).
 *
 * **Solo ofrece las habilitadas.** El backend responde 422 a una actividad deshabilitada o de otra
 * campaña, así que mostrarla sería ofrecer algo que no se puede guardar. Es la diferencia con el
 * filtro de la lista (`AgentsFilters`), que sí las muestra todas: ahí se busca en lo que ya existe,
 * acá se decide lo que va a existir.
 *
 * Cada opción lleva su color, el mismo que va a tener en la grilla, porque es así como Planeación
 * reconoce una actividad (T-009).
 */
interface AgentActivitiesFieldProps {
  /** El catálogo completo de la campaña; el recorte a las habilitadas lo hace este componente. */
  activities: readonly Activity[];
  /** La primera lectura del catálogo está en viaje. */
  isLoading: boolean;
  /** Por qué no se pudo cargar el catálogo, si falló. */
  loadError: string | null;
  /** Vuelve a pedir el catálogo. */
  onReload: () => void;
  selected: readonly string[];
  onToggle: (activityId: string) => void;
  /** Qué falta en este campo, si falta algo. */
  error: string | undefined;
  /** Para que el mensaje de error quede asociado al grupo. */
  errorId: string;
  disabled: boolean;
}

export function AgentActivitiesField({
  activities,
  isLoading,
  loadError,
  onReload,
  selected,
  onToggle,
  error,
  errorId,
  disabled,
}: AgentActivitiesFieldProps) {
  const available = useMemo(() => activities.filter((it) => it.is_enabled), [activities]);
  const chosen = new Set(selected);

  // `aria-describedby` y no `aria-invalid`: el rol `group` de un `fieldset` no admite el segundo,
  // así que el mensaje se asocia al grupo y el estado inválido lo comunica el texto.
  return (
    <fieldset aria-describedby={error === undefined ? undefined : errorId}>
      <legend className="mb-1.5 text-[13px] text-[var(--text)]">
        Actividades que puede realizar
      </legend>

      {isLoading && <OpsSkeleton rows={3} label="Cargando actividades…" />}

      {/* El catálogo es una lectura aparte de la del alta y puede fallar sola. Sin él no hay nada
          que elegir, así que el aviso va con reintento: lo que no se puede es guardar un agente sin
          actividades, y menos todavía adivinar cuáles. */}
      {loadError !== null && (
        <p className="text-[12px] text-[var(--accent-800)]">
          No se pudieron cargar las actividades de la campaña: {loadError}{" "}
          <button type="button" onClick={onReload} className="font-medium underline">
            Reintentar
          </button>
        </p>
      )}

      {!isLoading && loadError === null && available.length === 0 && (
        <p className="text-[12px] text-[var(--neutral-700)]">
          La campaña todavía no tiene actividades habilitadas. Hay que configurarlas antes de dar de
          alta a un agente.
        </p>
      )}

      {available.length > 0 && (
        <ul className="flex max-h-[180px] flex-col overflow-y-auto">
          {available.map((activity) => (
            <li key={activity.id}>
              <label className="flex cursor-pointer items-center gap-2.5 px-1 py-1.5 text-[13px] text-[var(--text)] hover:bg-[var(--accent-100)]">
                <input
                  type="checkbox"
                  checked={chosen.has(activity.id)}
                  onChange={() => onToggle(activity.id)}
                  disabled={disabled}
                  className="h-3.5 w-3.5 accent-[var(--accent-700)]"
                />
                <ActivityChip
                  label={activity.name}
                  visual={opsCellVisual({ kind: "activity", color: activity.color })}
                  size="row"
                />
              </label>
            </li>
          ))}
        </ul>
      )}

      {error !== undefined && (
        <span id={errorId} role="alert" className="mt-1 block text-xs text-[var(--accent-800)]">
          {error}
        </span>
      )}
    </fieldset>
  );
}
