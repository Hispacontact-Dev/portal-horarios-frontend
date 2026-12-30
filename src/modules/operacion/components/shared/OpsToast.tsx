import { Toast } from "@/components/ui/Toast";

/**
 * El aviso efímero del chasis, en su esquina.
 *
 * `Toast` pide `fixed`, pero la clase `panel` que también lleva declara `position: relative` y le gana:
 * suelto, se dibuja en el flujo de la página y empuja el contenido. El contenedor es el que queda fijo.
 */
export function OpsToast({ message }: { message: string }) {
  return (
    <div className="fixed bottom-0 right-0 z-30 max-w-[90vw]">
      <Toast message={message} />
    </div>
  );
}
