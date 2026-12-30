// Paleta base de actividades y tonos neutros de celda (T-009).
//
// Dos mitades con reglas distintas, y no conviene mezclarlas:
//
//   - `ACTIVITY_PALETTE` es una **sugerencia**: los cinco tonos de la herramienta actual, para que
//     Planeación tenga de dónde elegir al configurar las actividades de una campaña. Lo que se
//     pinta sigue siendo el color que devuelve el backend, no este.
//   - Los neutros de celda son **decisión del módulo**: una celda que no es una actividad —vacía,
//     fuera de turno, con un estado de ausencia— no tiene color configurable y no debería tenerlo.
//
// Cada tono de la paleta está elegido para que el texto que le calcula `textOn` llegue a 4.5:1, el
// umbral AA de WCAG 2.1 para texto normal, y el ratio medido va anotado al lado. No es una
// formalidad: un color de mitad de rampa no llega a 4.5:1 **ni con tinta ni con papel**, porque
// entre los dos umbrales hay una franja ciega. Dos de los cinco tonos que siembra el backend caen
// justo ahí (`#ef4444` da 4.40 y `#a855f7` da 4.18), así que la paleta los corre al tono vecino que
// sí pasa. Los otros tres son los del backend tal cual.
//
// Acá viven los hex del módulo, y no hay otros: ningún componente del módulo escribe un color a
// mano (T-001 §2.3).

import { isHexColor } from "./contrast";

export interface ActivitySwatch {
  /** Identificador estable del tono. No se muestra. */
  key: string;
  /** Con lo que Planeación lo elige. */
  label: string;
  hex: string;
}

export const ACTIVITY_PALETTE: readonly ActivitySwatch[] = [
  { key: "orange", label: "Naranja", hex: "#f59e0b" }, // texto tinta, 7.70:1
  { key: "red", label: "Rojo", hex: "#b91c1c" }, // texto papel, 5.78:1
  { key: "blue", label: "Azul", hex: "#2563eb" }, // texto papel, 4.62:1
  { key: "purple", label: "Morado", hex: "#9333ea" }, // texto papel, 4.81:1
  { key: "green", label: "Verde claro", hex: "#22c55e" }, // texto tinta, 7.26:1
];

/**
 * El fondo de una actividad cuyo color no se puede pintar.
 *
 * Es el hex de `--neutral-700`, el mismo gris que la pantalla del agente ya usaba de respaldo. Son
 * tres casos distintos con el mismo final: la actividad trae `color: ""` (un documento guardado
 * antes de que el backend validara el formato), trae algo que no es un hex, o no se pudo resolver
 * contra el catálogo, que es una petición aparte y puede fallar sola. En los tres la celda se
 * pinta: lo que se pierde es el color, no la programación. Texto papel, 5.87:1.
 */
export const NEUTRAL_CELL_BG = "#5d5d60";

/**
 * Franja dentro del turno todavía sin programar: el verde claro con el que la herramienta de
 * Planeación marca lo libre (T-050). Es el lugar donde falta asignar, así que tiene que distinguirse
 * de la franja fuera de turno. Texto apagado, 5.79:1.
 */
export const CELL_EMPTY_BG = "#e4f5e7";

/** Franja fuera del turno del agente (`ProgramCell.content === null`). Texto tinta, 14.66:1. */
export const CELL_BLOCKED_BG = "#f1f1f2";

/**
 * Celda con un estado de ausencia. Texto tinta, 12.91:1.
 *
 * Un tono y no cinco: `AbsenceStatus` no declara `color` y no se le agrega. El catálogo de Estados
 * del portal de Junta está en producción y darle alcance por campaña o color lo rompería
 * (decisión C-05).
 */
export const CELL_ABSENCE_BG = "#e3e3e5";

/**
 * Las rayas a 45° de la celda bloqueada, el mismo patrón que el portal de Junta usa para "sin
 * horario". Se repite acá en vez de reusar la clase `.stripes` de `globals.css` porque la celda lo
 * necesita compuesto con su propio fondo, no reemplazándolo.
 */
export const STRIPE_PATTERN = "repeating-linear-gradient(45deg, #cfcfd1 0 4px, transparent 4px 8px)";

/**
 * El color con el que se pinta una actividad, siempre pintable.
 *
 * `undefined` es "no se pudo resolver contra el catálogo"; un valor que no es hex es un color que el
 * backend aceptó sin validar (`ActivityCreate.color` es `str` libre hoy). Los dos caen en el
 * respaldo neutro en vez de dejar la celda sin fondo o con un `background` que el navegador ignora.
 */
export function activityColorOf(color: string | undefined): string {
  if (color === undefined || !isHexColor(color)) return NEUTRAL_CELL_BG;
  return color.toLowerCase();
}
