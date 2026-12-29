// Mock de `/notificaciones`. Contrato: `backlog/ANEXO-A-T005-CONTRATO-API.md` §4.
//
// Son las del usuario en sesión: el destinatario sale del token, no de un parámetro. C-13 sigue
// abierta, así que acá hay lo mínimo, listar y marcar leída.

import type { OpsNotification } from "../../types/notification";
import { mockError, route, type OpsMockRoute } from "../http";
import { store } from "../store";

function markRead(notificationId: string): OpsNotification {
  const { notifications } = store();
  const index = notifications.findIndex((it) => it.id === notificationId);
  if (index === -1) throw mockError(404, "La notificación no existe");

  const current = notifications[index];
  // Marcar leída dos veces no es un conflicto ni mueve la fecha: la primera lectura es la que vale.
  if (current.read_at !== null) return current;

  const read: OpsNotification = {
    ...current,
    read_at: new Date().toISOString().slice(0, 19),
  };
  notifications[index] = read;
  return read;
}

export const NOTIFICATION_ROUTES: OpsMockRoute[] = [
  route("GET", /^\/notificaciones$/, () =>
    // De la más reciente a la más vieja, que es como se lee una bandeja.
    [...store().notifications].sort((left, right) =>
      right.created_at.localeCompare(left.created_at),
    ),
  ),
  route("PUT", /^\/notificaciones\/([^/]+)\/leida$/, (request) => markRead(request.params[0])),
];
