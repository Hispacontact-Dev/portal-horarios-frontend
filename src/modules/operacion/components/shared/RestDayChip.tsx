"use client";

import { restContent } from "../../engine/program";
import type { AbsenceStatus } from "../../types/absenceStatus";
import type { DayProgram } from "../../types/program";
import { opsCellVisual } from "../../theme/cell";
import { ActivityChip, resolveCellLabel } from "./ActivityChip";

/**
 * El día de descanso, pintado con el estado con el que se registró (T-048): "Descanso semanal",
 * "Vacaciones". No pinta nada si ese día no se descansa.
 *
 * Va en lugar de los tramos y no al lado: el día puede conservar los que tenía programados, pero
 * mientras descanse no se cumplen.
 */
interface RestDayChipProps {
  day: DayProgram;
  statuses: readonly AbsenceStatus[];
}

export function RestDayChip({ day, statuses }: RestDayChipProps) {
  if (!day.is_rest) return null;

  const content = restContent(day);
  // Sin el estado en mano —el catálogo no llegó, o el backend no lo manda— se dice "Descanso" y no el
  // id: que ese día no trabaja se sabe igual, y es lo que importa.
  const isKnown =
    content?.kind === "absence" && statuses.some((status) => status.id === content.status_id);
  const label =
    isKnown && content !== null
      ? resolveCellLabel(content, [], statuses)
      : { name: "Descanso", visual: opsCellVisual({ kind: "absence" }) };

  return <ActivityChip label={label.name} visual={label.visual} size="row" />;
}
