"use client";

import { cn } from "@/lib/utils/cn";

import { opsCellVisual, type OpsCellVisual } from "../../theme/cell";
import type { AbsenceStatus } from "../../types/absenceStatus";
import type { Activity } from "../../types/activity";

/**
 * La leyenda de la grilla: qué significa cada celda y de qué color se pinta.
 *
 * Es la pieza que hace verificable a T-009 mientras la grilla no existe, pero no es un andamio: la
 * herramienta actual tiene su leyenda y la grilla la va a necesitar igual, porque el color de una
 * actividad lo configura cada campaña y no hay forma de deducirlo mirando la celda.
 *
 * Los nombres y los colores salen del catálogo del backend, no de una lista escrita acá: una
 * actividad nueva aparece en la leyenda sin tocar este archivo.
 */
interface ProgramCellLegendProps {
  activities: readonly Activity[];
  statuses: readonly AbsenceStatus[];
}

// La muestra tiene el tamaño de una celda de la grilla, no de un `Badge`: lo que se está
// verificando es si el texto se lee **dentro de la celda**, y en una muestra más chica no se ve.
const SWATCH_CLASS =
  "flex h-[26px] min-w-[104px] items-center justify-center px-2 text-center text-[11px] font-medium";

const GROUP_LABEL_CLASS =
  "mb-1.5 block text-[11px] uppercase tracking-[.12em] text-[var(--neutral-700)]";

/**
 * El color de la primera actividad habilitada del catálogo, para mostrar los modificadores sobre un
 * contenido real. `undefined` —catálogo vacío o todo deshabilitado— cae en el respaldo neutro, que
 * es exactamente lo que se vería en la grilla.
 */
function sampleColor(activities: readonly Activity[]): string | undefined {
  for (const activity of activities) {
    if (activity.is_enabled) return activity.color;
  }
  return undefined;
}

interface SwatchProps {
  label: string;
  visual: OpsCellVisual;
}

function Swatch({ label, visual }: SwatchProps) {
  return (
    <span className={cn(SWATCH_CLASS, visual.className)} style={visual.style}>
      {label}
    </span>
  );
}

export function ProgramCellLegend({ activities, statuses }: ProgramCellLegendProps) {
  const sample = sampleColor(activities);

  return (
    <section className="panel anim-up px-[22px] py-5" style={{ animationDelay: ".12s" }}>
      <header className="mb-3">
        <h2 className="text-[13px] font-semibold tracking-wide text-[var(--text)]">
          Celdas de la grilla
        </h2>
      </header>

      <div className="flex flex-col gap-4">
        <div>
          <span className={GROUP_LABEL_CLASS}>Actividades de la campaña</span>
          {activities.length === 0 ? (
            <p className="text-[12px] text-[var(--neutral-700)]">
              Esta campaña todavía no tiene actividades en el catálogo.
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {activities.map((activity) => (
                <Swatch
                  key={activity.id}
                  // Una actividad deshabilitada ya no se puede asignar, pero puede seguir pintada en
                  // una semana guardada antes: la leyenda tiene que poder decodificarla.
                  label={activity.is_enabled ? activity.name : `${activity.name} · deshabilitada`}
                  visual={opsCellVisual({ kind: "activity", color: activity.color })}
                />
              ))}
            </div>
          )}
        </div>

        <div>
          <span className={GROUP_LABEL_CLASS}>Estados de ausencia</span>
          {statuses.length === 0 ? (
            <p className="text-[12px] text-[var(--neutral-700)]">
              El catálogo de estados de programación está vacío.
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {/* Todos en el mismo neutro, a propósito: `AbsenceStatus` no tiene color y no se le
                  agrega (decisión C-05). Lo que distingue a un estado de otro es el nombre. */}
              {statuses.map((status) => (
                <Swatch
                  key={status.id}
                  label={status.is_enabled ? status.name : `${status.name} · deshabilitado`}
                  visual={opsCellVisual({ kind: "absence" })}
                />
              ))}
            </div>
          )}
        </div>

        <div>
          <span className={GROUP_LABEL_CLASS}>Marcas de la celda</span>
          <div className="flex flex-wrap gap-1.5">
            {/* Las tres sobre el mismo contenido, que es el punto: la marca se suma al color de la
                actividad en vez de reemplazarlo. */}
            <Swatch
              label="Normal"
              visual={opsCellVisual({ kind: "activity", color: sample })}
            />
            <Swatch
              label="Seleccionada"
              visual={opsCellVisual({ kind: "activity", color: sample, selected: true })}
            />
            <Swatch
              label="Con conflicto"
              visual={opsCellVisual({ kind: "activity", color: sample, conflict: true })}
            />
          </div>
          <p className="mt-1.5 text-[12px] text-[var(--neutral-700)]">
            Las dos marcas se componen con cualquier contenido y entre sí. Qué cuenta como conflicto
            lo decide la edición de la grilla: hoy el estilo está definido, no detectado.
          </p>
        </div>

        <div>
          <span className={GROUP_LABEL_CLASS}>Franjas sin programación</span>
          <div className="flex flex-wrap gap-1.5">
            <Swatch label="Sin programar" visual={opsCellVisual({ kind: "empty" })} />
            <Swatch label="Fuera de turno" visual={opsCellVisual({ kind: "blocked" })} />
          </div>
          <p className="mt-1.5 text-[12px] text-[var(--neutral-700)]">
            No son lo mismo: en la celda sin programar hay jornada que cubrir, y en la de fuera de
            turno el agente no tiene turno asignado en esa franja.
          </p>
        </div>
      </div>
    </section>
  );
}
