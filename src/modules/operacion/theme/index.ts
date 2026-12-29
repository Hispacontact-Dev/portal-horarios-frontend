// Capa de color del módulo: la paleta, los neutros de celda y el cálculo de contraste.
//
// Es de uso interno —no hay nada que el chasis ni `src/app/(ops)/` tengan que importar de acá—,
// pero el barril existe igual para que dentro del módulo se vea de una qué expone la capa.
export {
  INK,
  PAPER,
  isHexColor,
  parseHexColor,
  relativeLuminance,
  contrastRatio,
  contrastRatioOf,
  textOn,
  darken,
  MIN_TEXT_CONTRAST,
  bestTextContrast,
  meetsContrastFloor,
  colorDistance,
  SIMILAR_COLOR_DISTANCE,
} from "./contrast";
export type { RgbColor } from "./contrast";
export {
  ACTIVITY_PALETTE,
  NEUTRAL_CELL_BG,
  CELL_EMPTY_BG,
  CELL_BLOCKED_BG,
  CELL_ABSENCE_BG,
  STRIPE_PATTERN,
  activityColorOf,
} from "./palette";
export type { ActivitySwatch } from "./palette";
export { opsCellVisual } from "./cell";
export type { OpsCellInput, OpsCellKind, OpsCellStyle, OpsCellVisual } from "./cell";
