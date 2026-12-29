"use client";

import { cn } from "@/lib/utils/cn";

/**
 * Placeholder de carga con la forma de lo que viene: una barra por fila.
 *
 * Reemplaza al spinner centrado en las listas y tablas del módulo. Un spinner no dice cuánto va a
 * ocupar la respuesta, así que el panel salta de alto cuando llega; el esqueleto ya reserva el
 * espacio. Sigue el idioma visual del chasis (`animate-pulse` sobre `--divider`), que no se puede
 * importar porque vive fuera de los adaptadores permitidos al módulo.
 *
 * ```tsx
 * {state.status === "loading" && <OpsSkeleton rows={7} label="Cargando tu horario…" />}
 * ```
 */
interface OpsSkeletonProps {
  /** Cuántas filas se insinúan. La cantidad que se espera, no una fija. */
  rows: number;
  /** Qué se está cargando. No se ve: lo anuncia el lector de pantalla. */
  label: string;
  className?: string;
}

export function OpsSkeleton({ rows, label, className }: OpsSkeletonProps) {
  return (
    // `role="status"` y el texto en `sr-only`: el lector anuncia qué se está cargando sin que haya
    // texto en pantalla. Las barras van `aria-hidden` porque no son contenido, son el hueco.
    //
    // **Sin `aria-busy` acá.** Sería redundante con `role="status"`, y algunos lectores silencian el
    // contenido de una región marcada como ocupada: justo el `sr-only` que este nodo existe para
    // anunciar. Si hace falta, va en el contenedor que se está llenando, no en el esqueleto.
    <div role="status" className={cn("flex flex-col gap-2 py-3", className)}>
      <span className="sr-only">{label}</span>

      {Array.from({ length: rows }, (_, row) => (
        <div key={row} aria-hidden="true" className="flex items-center gap-3">
          <div className="h-3.5 w-28 animate-pulse rounded bg-[var(--divider)]" />
          <div className="h-3.5 flex-1 animate-pulse rounded bg-[var(--divider)]" />
          <div className="h-3.5 w-14 animate-pulse rounded bg-[var(--divider)]" />
        </div>
      ))}
    </div>
  );
}
