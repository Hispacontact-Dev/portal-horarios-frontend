// El módulo de operación se publica de forma controlada: nace apagado y se enciende por
// entorno. Es publicación controlada, no control de acceso — la variable es `NEXT_PUBLIC_` y
// viaja en el bundle, así que el acceso real lo sostienen el guard por rol y el backend.
export function isOpsModuleEnabled(): boolean {
  return process.env.NEXT_PUBLIC_OPS_ENABLED === "true";
}

// Sirve el módulo con datos de ejemplo en vez de pegarle al backend (T-006). Nace apagado y es
// independiente del flag de publicación: encenderla sin `NEXT_PUBLIC_OPS_ENABLED` no hace nada,
// porque el layout del módulo responde 404 antes de que ninguna pantalla pida un dato.
//
// `docs/constitution.md` §5 solo admite datos simulados como "fixtures explícitamente marcados como
// tales": las fixtures viven en `mocks/` y esta variable es lo que las marca en tiempo de ejecución.
export function areOpsMocksEnabled(): boolean {
  return process.env.NEXT_PUBLIC_OPS_MOCKS === "true";
}

const DEFAULT_MOCK_LATENCY_MS = 150;
const DEFAULT_MOCK_AGENT_COUNT = 24;

/**
 * Lee un entero no negativo de una variable de entorno, o devuelve el valor por omisión.
 *
 * Un valor inservible (vacío, texto, negativo) cae en el por omisión en vez de propagar un `NaN`:
 * son perillas de desarrollo, y una mal tipeada no tiene por qué dejar la pantalla en blanco.
 */
function readCount(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === "") return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0) return fallback;
  return value;
}

/**
 * Retardo artificial de cada respuesta mockeada, en milisegundos.
 *
 * Por omisión no es cero: sin retardo los estados de carga se resuelven en el mismo frame y no hay
 * forma de ver un spinner ni de comprobar que `useAsyncResource` cancela lo que quedó en vuelo.
 */
export function opsMocksLatencyMs(): number {
  return readCount(process.env.NEXT_PUBLIC_OPS_MOCKS_LATENCY, DEFAULT_MOCK_LATENCY_MS);
}

/**
 * Agentes que siembra el generador de semanas. Subirlo es la prueba de carga que pide T-006: la
 * grilla son agentes en filas por franjas en columnas, así que el costo crece con este número.
 */
export function opsMocksAgentCount(): number {
  return readCount(process.env.NEXT_PUBLIC_OPS_MOCKS_AGENTS, DEFAULT_MOCK_AGENT_COUNT);
}
