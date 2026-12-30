"use client";

import { useId, type ReactNode } from "react";

import { Button } from "@/components/ui/Button";

/** Una pregunta antes de algo que se guarda en el momento. Va adentro de un `Modal`. */
interface ConfirmDialogProps {
  title: string;
  confirmLabel: string;
  children: ReactNode;
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmDialog({
  title,
  confirmLabel,
  children,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  const titleId = useId();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="panel w-[min(92vw,460px)] bg-[var(--bg)] px-[22px] py-5"
    >
      <h2 id={titleId} className="font-heading text-[22px] font-semibold uppercase leading-none">
        {title}
      </h2>
      <div className="mt-4 text-[13px] text-[var(--text)]">{children}</div>
      <footer className="mt-5 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose} autoFocus>
          Cancelar
        </Button>
        <Button onClick={onConfirm}>{confirmLabel}</Button>
      </footer>
    </div>
  );
}
