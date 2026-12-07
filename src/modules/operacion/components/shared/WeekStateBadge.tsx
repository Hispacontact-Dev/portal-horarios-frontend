"use client";

import { Badge } from "@/components/ui/Badge";
import { cn } from "@/lib/utils/cn";

import type { WeekPublicationState } from "../../types/publication";

/**
 * En qué estado está una semana de programación.
 *
 * **Son dos estados y no tres.** El backlog de T-011 pedía "Borrador / Publicada / Modificada",
 * pero ninguna de las dos cosas se sostiene contra el contrato ni contra las convenciones:
 *
 *   - el contrato modela `draft` y `published` y nada más (`types/publication.ts`), y los tipos
 *     reflejan el backend, no la UI: inventar `modified` acá sería acomodar el contrato a una
 *     insignia. Si una semana editada después de publicarse necesita su propio estado, lo define
 *     C-07 y es T-084;
 *   - en pantalla se escribe "En construcción", **nunca "Borrador"** (T-001 §2.2).
 *
 * ```tsx
 * <WeekStateBadge state={publication.state} />
 * ```
 */
interface WeekStateBadgeProps {
  state: WeekPublicationState;
  className?: string;
}

const STATE_LABEL: Record<WeekPublicationState, string> = {
  draft: "En construcción",
  published: "Publicada",
};

// La semana en construcción va en neutro y la publicada en el acento: lo que hay que distinguir de
// un vistazo es si los agentes ya la están viendo.
const STATE_CLASS: Record<WeekPublicationState, string> = {
  draft: "border border-[var(--divider)] text-[var(--neutral-700)]",
  published: "border border-[var(--accent)] text-[var(--accent-700)]",
};

export function WeekStateBadge({ state, className }: WeekStateBadgeProps) {
  return <Badge className={cn(STATE_CLASS[state], className)}>{STATE_LABEL[state]}</Badge>;
}
