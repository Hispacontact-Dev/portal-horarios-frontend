// Las piezas de transporte del mock: la forma de una ruta, la de una petición, el retardo y el
// error. Nada de dominio vive acá.
//
// Esta carpeta entera es la excepción que `docs/constitution.md` §5 admite —"fixtures
// explícitamente marcados como tales"— y solo se alcanza con `NEXT_PUBLIC_OPS_MOCKS=true`.

import { z } from "zod";

import { ApiError } from "@/lib/api/client";

import { opsMocksLatencyMs } from "../utils/feature-flag";

export type OpsMockMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface OpsMockRequest {
  method: OpsMockMethod;
  /** Los segmentos que capturó el patrón de la ruta, en orden de aparición. */
  params: string[];
  query: URLSearchParams;
  /** El cuerpo tal como lo pasó el servicio, sin serializar. */
  body: unknown;
}

/**
 * Lo que devuelve un handler es el payload **crudo**, como lo mandaría el backend: después pasa por
 * `normalizeOpsPayload` y por el esquema de T-004 igual que una respuesta real. Por eso el tipo es
 * `unknown` y no el tipo del recurso — si la fixture se desvía del contrato, tiene que fallar en la
 * validación, no quedar tapada por el tipo.
 */
export type OpsMockHandler = (request: OpsMockRequest) => unknown;

export interface OpsMockRoute {
  method: OpsMockMethod;
  /** Patrón sobre el pathname, sin query. Cada grupo de captura es un parámetro de la ruta. */
  pattern: RegExp;
  handler: OpsMockHandler;
}

export function route(method: OpsMockMethod, pattern: RegExp, handler: OpsMockHandler): OpsMockRoute {
  return { method, pattern, handler };
}

// El `statusText` que el navegador pondría en cada respuesta. Hace falta porque `apiFetch` arma el
// `message` del error con `body?.message ?? response.statusText`, y el backend del módulo manda
// `detail`, no `message` (acuerdo §3): el copy útil lo levanta `detailMessage()` en `client.ts`.
const STATUS_TEXT: Record<number, string> = {
  403: "Forbidden",
  404: "Not Found",
  409: "Conflict",
  422: "Unprocessable Entity",
};

/**
 * El error de negocio del mock, armado igual que lo armaría el chasis con una respuesta de FastAPI:
 * cuerpo `{ detail }` y nada más. Replicar esa forma es lo que hace que un 409 probado contra el
 * mock se vea igual contra el backend real.
 */
export function mockError(status: number, detail: string): ApiError {
  return new ApiError({ status, message: STATUS_TEXT[status] ?? "Error", body: { detail } });
}

// `classifyError` reconoce la cancelación por el `name`, no por el tipo, así que un Error con el
// nombre cambiado alcanza y no hace falta `DOMException`, que no existe en todos los runtimes.
function abortError(): Error {
  const err = new Error("La petición fue cancelada");
  err.name = "AbortError";
  return err;
}

/**
 * El retardo artificial de cada respuesta. Respeta la señal de cancelación porque `useAsyncResource`
 * aborta al cambiar de deps o desmontar: un mock que la ignorara resolvería peticiones que ya nadie
 * está esperando y taparía justo los errores que esa cancelación evita.
 */
export function mockDelay(signal?: AbortSignal): Promise<void> {
  const ms = opsMocksLatencyMs();
  if (ms === 0) return Promise.resolve();

  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError());
      return;
    }

    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError());
    };

    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);

    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Un 422 con la forma exacta del de Pydantic: `detail` como **array** de errores con `loc` y `msg`.
 *
 * Importa que sea un array y no un string: es la rama que `detailMessage()` aplana a una línea en
 * `api/client.ts`, y es la única forma de comprobar que esa rama funciona antes de que el backend
 * mande un 422 de verdad.
 */
export function mockValidationError(issues: { field: string; message: string }[]): ApiError {
  return new ApiError({
    status: 422,
    message: STATUS_TEXT[422],
    body: {
      detail: issues.map((issue) => ({
        loc: ["body", ...issue.field.split(".").filter((part) => part !== "")],
        msg: issue.message,
      })),
    },
  });
}

/**
 * Valida el cuerpo que llegó con el esquema de alta o edición de T-004 y devuelve el valor tipado.
 *
 * El mock valida la entrada por el mismo motivo que el backend: un cuerpo incompleto tiene que
 * volver como 422 con el campo señalado, no entrar al store y reventar en la lectura siguiente.
 */
export function parseMockBody<TSchema extends z.ZodType>(
  schema: TSchema,
  body: unknown,
): z.infer<TSchema> {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw mockValidationError(
      result.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      })),
    );
  }
  return result.data as z.infer<TSchema>;
}
