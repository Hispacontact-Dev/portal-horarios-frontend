"use client";

import { cn } from "@/lib/utils/cn";

import { opsCellVisual, type OpsCellVisual } from "../../theme/cell";
import type { AbsenceStatus } from "../../types/absenceStatus";
import type { Activity } from "../../types/activity";
import type { ProgramCellContent } from "../../types/program";

/**
 * Lo que hay en una celda, pintado con su color (T-009).
 *
 * Es la pieza que hace que el agente y Planeación vean el mismo color para la misma actividad: la
 * grilla, la barra de tramos de "Mi horario" y la leyenda comparten este componente, así que un
 * cambio en la capa de color llega a los tres a la vez.
 *
 * ```tsx
 * const label = resolveCellLabel(segment.content, activities, statuses);
 * <ActivityChip label={label.name} visual={label.visual} size="row" />
 * ```
 */
interface ActivityChipProps {
  label: string;
  visual: OpsCellVisual;
  /**
   * `row` es una barra dentro de una fila; `legend` es la muestra de la leyenda, que va más alta y
   * con ancho mínimo porque ahí lo que se verifica es si el texto se lee **dentro de la celda**.
   */
  size: "row" | "legend";
}

const SIZE_CLASS: Record<ActivityChipProps["size"], string> = {
  row: "flex h-[22px] items-center px-2 text-[12px] font-medium",
  legend:
    "flex h-[26px] min-w-[104px] items-center justify-center px-2 text-center text-[11px] font-medium",
};

export function ActivityChip({ label, visual, size }: ActivityChipProps) {
  return (
    <span className={cn(SIZE_CLASS[size], visual.className)} style={visual.style}>
      {label}
    </span>
  );
}

export interface CellLabel {
  name: string;
  visual: OpsCellVisual;
}

/**
 * El nombre y el color de un contenido de celda, resueltos contra los catálogos.
 *
 * **Si el catálogo no está, cae en el id y sigue.** Las lecturas de actividades y estados llegan por
 * peticiones aparte de la del horario, así que pueden estar cargando o fallar solas, y las horas
 * —el dato que el agente vino a buscar— no dependen de ellas. Una actividad sin resolver entra con
 * `color: undefined` y la capa de color le da el respaldo neutro.
 */
export function resolveCellLabel(
  content: ProgramCellContent,
  activities: readonly Activity[],
  statuses: readonly AbsenceStatus[],
): CellLabel {
  if (content.kind === "activity") {
    const activity = activities.find((it) => it.id === content.activity_id);
    return {
      name: activity?.name ?? content.activity_id,
      visual: opsCellVisual({ kind: "activity", color: activity?.color }),
    };
  }

  const status = statuses.find((it) => it.id === content.status_id);
  // Las ausencias no tienen color en el catálogo (`AbsenceStatus` no declara uno): van en el neutro
  // de la celda con estado.
  return {
    name: status?.name ?? content.status_id,
    visual: opsCellVisual({ kind: "absence" }),
  };
}
