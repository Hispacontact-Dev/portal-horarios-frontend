// Azar determinista para los datos de ejemplo (T-006).
//
// Determinista a propósito: la misma semilla da la misma grilla, siempre. Con `Math.random()` una
// celda cambiaría de contenido en cada recarga, y un bug visto una vez no se podría volver a mirar.
//
// Es un generador congruencial lineal de diez líneas, no una dependencia: la constitución §1 exige
// justificar cada librería nueva y acá no hay nada que justificar.

export interface MockRandom {
  /** Un número en [0, 1). */
  next: () => number;
  /** Un entero en [0, maxExclusive). */
  int: (maxExclusive: number) => number;
  /** Un elemento. **El arreglo tiene que tener al menos uno**: con uno vacío devuelve `undefined`. */
  pick: <T>(items: readonly T[]) => T;
}

/** Hash FNV-1a de las partes que identifican la celda (agente, fecha…): la semilla reproducible. */
export function hashSeed(...parts: string[]): number {
  let hash = 2166136261;
  for (const part of parts) {
    for (let index = 0; index < part.length; index += 1) {
      hash ^= part.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
  }
  return hash >>> 0;
}

export function createRandom(seed: number): MockRandom {
  // El 1 de respaldo evita el punto fijo del generador: con estado 0 y estas constantes la
  // secuencia sale bien igual, pero depender de eso es frágil.
  let state = (seed === 0 ? 1 : seed) >>> 0;

  const next = (): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };

  const int = (maxExclusive: number): number => Math.floor(next() * maxExclusive);

  return { next, int, pick: (items) => items[int(items.length)] };
}
