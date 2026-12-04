// Los estilos de celda de la grilla (T-009).
//
// Es el equivalente, dentro del módulo, de `statusVisualProps` del portal de Junta: misma forma
// —`{ className, style }`— y mismo criterio de devolver **solo color**, nunca geometría. El tamaño,
// el padding y la tipografía los pone quien la usa, porque la celda de la grilla, el tramo del
// horario del agente y la muestra de la leyenda miden distinto y se pintan igual.
//
// Está escrito acá y no reusado porque `@/lib/utils/scheduleStatus` está **prohibido** para el
// módulo por la regla de lint de la frontera (T-003).
//
// El color de la actividad se aplica como **variables en línea**, no como clase: lo elige Planeación
// por campaña y se conoce en tiempo de ejecución, así que no hay clase de Tailwind que lo contenga.
// Las clases leen las variables y no cambian nunca.
//
// `selected` y `conflict` son **modificadores**, no contenidos: se componen con cualquiera de los
// cuatro `kind` y con el otro modificador. Una celda puede estar seleccionada y en conflicto a la
// vez, y las dos marcas tienen que verse.

import type { CSSProperties } from "react";

import { darken, textOn } from "./contrast";
import {
  CELL_ABSENCE_BG,
  CELL_BLOCKED_BG,
  CELL_EMPTY_BG,
  STRIPE_PATTERN,
  activityColorOf,
} from "./palette";

/**
 * Qué hay en la celda. Son los cuatro contenidos posibles, y salen del modelo:
 *
 *   - `activity` y `absence` son las dos ramas de `ProgramCellContent`.
 *   - `blocked` es `ProgramCell.content === null`: la franja cae fuera del turno del agente, ahí no
 *     hay jornada que cubrir.
 *   - `empty` es una franja dentro del turno todavía sin programar. **No es lo mismo que
 *     `blocked`**, y la diferencia es de negocio: en esta falta trabajo por asignar.
 */
export type OpsCellKind = "empty" | "blocked" | "activity" | "absence";

/**
 * Las variables de tema de la celda.
 *
 * `CSSProperties` no declara propiedades personalizadas, así que el tipo las admite aparte. Sigue
 * siendo asignable a `style`.
 */
export type OpsCellStyle = CSSProperties & Record<`--ops-cell-${string}`, string>;

export interface OpsCellVisual {
  className: string;
  style: OpsCellStyle;
}

export interface OpsCellInput {
  kind: OpsCellKind;
  /** Solo se lee con `kind: "activity"`: el color que trae la actividad del catálogo. */
  color?: string;
  /** La celda que se está editando. */
  selected?: boolean;
  /** La celda que hay que revisar. Quién lo decide no es de esta capa (ver el final del archivo). */
  conflict?: boolean;
}

// Las tres variables que pinta la celda, siempre las mismas. El borde sale de una variable propia
// —y no de `border-[var(--divider)]`— para que la celda con actividad pueda cerrarse con su propio
// color sin una clase aparte.
const CELL_CLASS =
  "border border-[var(--ops-cell-border)] bg-[var(--ops-cell-bg)] text-[var(--ops-cell-fg)]";

// Las celdas sin color configurable comparten borde: el divisor del tema.
const NEUTRAL_BORDER = "var(--divider)";

// Las dos celdas sin contenido van con el texto apagado a propósito: lo que dicen —una hora, un
// guion— es referencia, no información de la programación.
const MUTED_TEXT = "var(--neutral-700)";

/**
 * La selección va **hacia adentro** (`outline-offset` negativo): en una grilla de franjas de 30
 * minutos un borde que crece hacia afuera se come la celda vecina y mueve la fila.
 */
const SELECTED_STYLE: CSSProperties = {
  outline: "2px solid var(--accent)",
  outlineOffset: "-2px",
};

/**
 * El conflicto se marca con un anillo interior del **color del texto de la celda**, no con un color
 * fijo.
 *
 * Es la única marca que se garantiza legible sobre un fondo configurable: `--ops-cell-fg` ya pasó
 * por `textOn`, así que tiene contraste contra ese fondo sea el que sea. Un morado fijo se perdería
 * sobre una actividad azul oscura.
 *
 * **El color no alcanza como único indicador** (WCAG 1.4.1): quien use la celda tiene que sumarle
 * texto —un `title`, un glifo, la fila de la leyenda— y la grilla lo hará cuando exista la
 * detección.
 */
const CONFLICT_STYLE: CSSProperties = {
  boxShadow: "inset 0 0 0 2px currentColor",
};

/** El color de una celda, listo para `className` y `style`. */
export function opsCellVisual({
  kind,
  color,
  selected = false,
  conflict = false,
}: OpsCellInput): OpsCellVisual {
  const base = contentVisual(kind, color);
  if (!selected && !conflict) return base;

  return {
    className: base.className,
    style: {
      ...base.style,
      // El conflicto primero: si las dos marcas caen juntas, la selección es la de afuera y el
      // conflicto la de adentro, y se leen las dos.
      ...(conflict ? CONFLICT_STYLE : null),
      ...(selected ? SELECTED_STYLE : null),
    },
  };
}

// El color que le toca al contenido, sin modificadores.
function contentVisual(kind: OpsCellKind, color: string | undefined): OpsCellVisual {
  switch (kind) {
    case "activity": {
      // `activityColorOf` garantiza un hex pintable: si la actividad vino sin color, con basura o
      // no se pudo resolver contra el catálogo, acá ya llega el respaldo neutro.
      const background = activityColorOf(color);
      return {
        className: CELL_CLASS,
        style: {
          "--ops-cell-bg": background,
          "--ops-cell-fg": textOn(background),
          "--ops-cell-border": darken(background, 0.75),
        },
      };
    }

    case "absence":
      return {
        className: CELL_CLASS,
        style: {
          "--ops-cell-bg": CELL_ABSENCE_BG,
          "--ops-cell-fg": textOn(CELL_ABSENCE_BG),
          "--ops-cell-border": NEUTRAL_BORDER,
        },
      };

    case "blocked":
      return {
        className: CELL_CLASS,
        style: {
          "--ops-cell-bg": CELL_BLOCKED_BG,
          "--ops-cell-fg": MUTED_TEXT,
          "--ops-cell-border": NEUTRAL_BORDER,
          // Las rayas van sobre el fondo, no en su lugar: el fondo plano solo no distingue la
          // franja fuera de turno de una celda vacía en una pantalla de bajo contraste.
          backgroundImage: STRIPE_PATTERN,
        },
      };

    case "empty":
      return {
        className: CELL_CLASS,
        style: {
          "--ops-cell-bg": CELL_EMPTY_BG,
          "--ops-cell-fg": MUTED_TEXT,
          "--ops-cell-border": NEUTRAL_BORDER,
        },
      };
  }
}
