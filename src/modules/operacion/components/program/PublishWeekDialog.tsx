"use client";

import { useId } from "react";

import { Button } from "@/components/ui/Button";

/** Confirma la publicación de una semana, que no tiene vuelta atrás: el backend no despublica (C-07). */
interface PublishWeekDialogProps {
  weekLabel: string;
  /** Cuántos agentes no tienen nada programado en toda la semana. */
  unprogrammedCount: number;
  onConfirm: () => void;
  onClose: () => void;
}

export function PublishWeekDialog({
  weekLabel,
  unprogrammedCount,
  onConfirm,
  onClose,
}: PublishWeekDialogProps) {
  const titleId = useId();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="panel w-[min(92vw,440px)] bg-[var(--bg)] px-[22px] py-5"
    >
      <h2 id={titleId} className="font-heading text-[22px] font-semibold uppercase leading-none">
        Publicar la semana
      </h2>
      <p className="mt-4 text-[13px] text-[var(--text)]">
        Los agentes van a ver su horario del {weekLabel}. No se puede despublicar.
      </p>
      {unprogrammedCount > 0 && (
        <p className="mt-2 text-[13px] font-semibold text-[var(--accent-800)]">
          {unprogrammedCount === 1
            ? "1 agente no tiene nada programado."
            : `${unprogrammedCount} agentes no tienen nada programado.`}
        </p>
      )}
      <footer className="mt-5 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          Cancelar
        </Button>
        <Button onClick={onConfirm}>Publicar</Button>
      </footer>
    </div>
  );
}
