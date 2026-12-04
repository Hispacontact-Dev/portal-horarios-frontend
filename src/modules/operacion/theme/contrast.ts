// Contraste de texto sobre el color de una celda (T-009).
//
// El color de una actividad es dato de negocio: lo configura Planeación por campaña y llega del
// backend. Por eso ningún par (fondo, texto) se puede fijar de antemano como en el resto del
// portal, donde el color sale siempre de la rampa de `globals.css`: el color del texto hay que
// calcularlo con el fondo en la mano.
//
// La fórmula es la de WCAG 2.1 —luminancia relativa y ratio de contraste—, que es la misma que usan
// los verificadores de accesibilidad: lo que acá da 4.6 tiene que dar 4.6 también en la herramienta
// con la que alguien audite la pantalla.
//
// Lógica pura, sin React y sin DOM, igual que `engine/`.

// Espejo de los tokens `--text` y `--bg` de `app/globals.css`. Van como literal porque la fórmula
// necesita los canales RGB y una `var(…)` no se puede leer desde TypeScript. Son los dos únicos hex
// del tema que el módulo repite: si la rampa cambiara, se cambian acá.
export const INK = "#1d1f20";
export const PAPER = "#f2f2f3";

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

// Los canales de los dos colores de texto. Van en hexadecimal para que se lean como lo que son:
// los mismos valores que `INK` y `PAPER`, ya partidos, porque `textOn` corre una vez por celda y
// los dos son constantes.
const INK_RGB: RgbColor = { r: 0x1d, g: 0x1f, b: 0x20 };
const PAPER_RGB: RgbColor = { r: 0xf2, g: 0xf2, b: 0xf3 };

const HEX_SHORT = /^#[0-9a-f]{3}$/i;
const HEX_LONG = /^#[0-9a-f]{6}$/i;

/** Si el valor es un hex que se puede pintar y medir: `#abc` o `#aabbcc`. */
export function isHexColor(value: string): boolean {
  return HEX_SHORT.test(value) || HEX_LONG.test(value);
}

/**
 * Los canales de un hex, o `null` si no lo es.
 *
 * Devuelve `null` en vez de tirar: `activity.color` es `z.string()` libre y el backend todavía no
 * valida el formato, así que un valor inservible es un caso esperado, no un error de programa.
 */
export function parseHexColor(value: string): RgbColor | null {
  if (!isHexColor(value)) return null;
  const digits =
    value.length === 4
      ? `${value[1]}${value[1]}${value[2]}${value[2]}${value[3]}${value[3]}`
      : value.slice(1);
  return {
    r: Number.parseInt(digits.slice(0, 2), 16),
    g: Number.parseInt(digits.slice(2, 4), 16),
    b: Number.parseInt(digits.slice(4, 6), 16),
  };
}

// Un canal sRGB, linealizado. Es el paso que impide promediar los canales a ojo: el verde pesa
// mucho más que el azul en lo que el ojo lee como "claro".
function channelLuminance(channel: number): number {
  const ratio = channel / 255;
  return ratio <= 0.03928 ? ratio / 12.92 : Math.pow((ratio + 0.055) / 1.055, 2.4);
}

/** Luminancia relativa, 0 (negro) a 1 (blanco). */
export function relativeLuminance(color: RgbColor): number {
  return (
    0.2126 * channelLuminance(color.r) +
    0.7152 * channelLuminance(color.g) +
    0.0722 * channelLuminance(color.b)
  );
}

/** Ratio de contraste entre dos colores, de 1 (iguales) a 21 (negro sobre blanco). */
export function contrastRatio(a: RgbColor, b: RgbColor): number {
  const first = relativeLuminance(a);
  const second = relativeLuminance(b);
  const lighter = Math.max(first, second);
  const darker = Math.min(first, second);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * El ratio entre dos hex, o `null` si alguno no lo es.
 *
 * Existe para poder anotar y revisar la paleta con números, no para decidir en el render: ahí
 * decide `textOn`.
 */
export function contrastRatioOf(a: string, b: string): number | null {
  const first = parseHexColor(a);
  const second = parseHexColor(b);
  if (first === null || second === null) return null;
  return contrastRatio(first, second);
}

/**
 * El color de texto que mejor se lee sobre un fondo: tinta o papel, el que gane el ratio.
 *
 * **Elige el mejor de los dos, no uno que cumpla.** Un color de mitad de rampa puede no llegar a
 * 4.5:1 con ninguno —la franja ciega está entre los dos umbrales— y aun así hay que pintar la
 * celda: Planeación configuró ese color y la celda tiene que verse. Lo que garantiza el 4.5:1 es la
 * paleta (`ACTIVITY_PALETTE`), que está elegida para eso; esta función garantiza que, con cualquier
 * color, el texto sea el más legible de los dos posibles.
 *
 * Un fondo que no parsea cae en papel, que es el texto del respaldo neutro (oscuro) que se pinta
 * en su lugar.
 */
export function textOn(background: string): string {
  const color = parseHexColor(background);
  if (color === null) return PAPER;
  const onInk = contrastRatio(color, INK_RGB);
  const onPaper = contrastRatio(color, PAPER_RGB);
  return onInk >= onPaper ? INK : PAPER;
}

/**
 * El mismo color, más oscuro. `factor` 0.75 saca un borde que define la celda sin cambiarle el tono.
 *
 * Multiplica los canales en sRGB, sin linealizar: no es colorimetría, es el borde de un bloque de
 * color, y el resultado tiene que seguir leyéndose como "el mismo color un poco más oscuro".
 */
export function darken(color: string, factor: number): string {
  const rgb = parseHexColor(color);
  if (rgb === null) return color;
  const channel = (value: number) =>
    Math.max(0, Math.min(255, Math.round(value * factor)))
      .toString(16)
      .padStart(2, "0");
  return `#${channel(rgb.r)}${channel(rgb.g)}${channel(rgb.b)}`;
}
