"use client";

import { useId } from "react";

import { Button } from "@/components/ui/Button";

/** Confirma quitar los turnos marcados: se guarda en el momento y no hay deshacer. */
interface RemoveShiftsDialogProps {
  /** Lo marcado, en palabras: "3 agentes · Mar 29/12 a Jue 31/12". */
  selectionLabel: string;
  onConfirm: () => void;
  onClose: () => void;
}

export function RemoveShiftsDialog({
  selectionLabel,
  onConfirm,
  onClose,
}: RemoveShiftsDialogProps) {
  const titleId = useId();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="panel w-[min(92vw,440px)] bg-[var(--bg)] px-[22px] py-5"
    >
      <h2 id={titleId} className="font-heading text-[22px] font-semibold uppercase leading-none">
        Quitar el turno
      </h2>
      <p className="mt-4 text-[13px] font-semibold text-[var(--text)]">{selectionLabel}</p>
      <p className="mt-1 text-[13px] text-[var(--text)]">
        Los descansos y las actividades ya programadas no se borran.
      </p>
      <footer className="mt-5 flex justify-end gap-2">
        {/* El foco entra al diálogo: en la tabla, Escape además desmarcaría. */}
        <Button variant="secondary" onClick={onClose} autoFocus>
          Cancelar
        </Button>
        <Button onClick={onConfirm}>Quitar</Button>
      </footer>
    </div>
  );
}
