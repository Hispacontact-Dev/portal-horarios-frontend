"use client";

import { useCallback, useRef, type ReactNode } from "react";

import { Modal } from "@/components/ui/Modal";

interface OpsModalProps {
  isOpen: boolean;
  onClose: () => void;
  children: ReactNode;
}

/**
 * El `Modal` del chasis, con un `onClose` que no cambia de identidad.
 *
 * `Modal` se vuelve a suscribir al teclado cada vez que cambia `onClose`, y el chasis también escucha
 * cada tecla para renovar la sesión, lo que vuelve a dibujar la pantalla. Con un `onClose` nuevo por
 * render, esa vuelta le saca el escuchador al diálogo en medio del mismo Escape, y no cierra.
 */
export function OpsModal({ isOpen, onClose, children }: OpsModalProps) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const close = useCallback(() => closeRef.current(), []);

  return (
    <Modal isOpen={isOpen} onClose={close}>
      {children}
    </Modal>
  );
}
