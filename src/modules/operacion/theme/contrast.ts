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

/**
 * El piso de contraste del módulo: 4.5:1, el umbral AA de WCAG 2.1 para texto normal.
 *
 * Es el mismo número con el que está elegido cada tono de `ACTIVITY_PALETTE`, y por eso vive acá y
 * no en el formulario: la paleta lo cumple por construcción y lo que se tipea a mano se mide contra
 * él (T-025). Un solo valor para los dos lados, para que no se puedan separar.
 */
export const MIN_TEXT_CONTRAST = 4.5;

/**
 * El mejor ratio que un fondo consigue con los dos colores de texto posibles.
 *
 * Es el ratio del texto que `textOn` realmente va a elegir, no el de uno de los dos a priori: son
 * la misma decisión mirada desde el número en vez de desde el color. `null` cuando el valor no es
 * un hex que se pueda medir.
 */
export function bestTextContrast(background: string): number | null {
  const color = parseHexColor(background);
  if (color === null) return null;
  return Math.max(contrastRatio(color, INK_RGB), contrastRatio(color, PAPER_RGB));
}

/**
 * Si el texto que se va a pintar sobre ese fondo llega al piso del módulo.
 *
 * **Un valor que no es hex cuenta como que cumple.** No es indulgencia: el hex mal escrito ya es un
 * error del campo que bloquea el envío, y sumarle encima una advertencia de legibilidad sería
 * decirle dos cosas distintas sobre el mismo problema a alguien que todavía está tipeando el color.
 * La advertencia es para los hex válidos pero ilegibles, que son los que el backend acepta sin
 * chistar.
 */
export function meetsContrastFloor(background: string): boolean {
  const ratio = bestTextContrast(background);
  return ratio === null || ratio >= MIN_TEXT_CONTRAST;
}

/**
 * La distancia entre dos colores dentro del cubo sRGB: 0 es el mismo color, ~441 es negro contra
 * blanco.
 *
 * **No se puede usar `contrastRatio` para esto.** El contraste mide claridad, no color: un rojo y
 * un verde de la misma luminancia dan ratio ≈ 1.0 —el mismo número que daría un color consigo
 * mismo— y en la grilla se distinguen perfectamente. Lo que hay que medir acá es qué tan lejos
 * están los dos colores uno del otro, y para eso la distancia entre sus canales alcanza.
 *
 * Es aritmética sobre los canales sin linealizar, como `darken`: no es colorimetría —ΔE de CIELAB
 * sería lo riguroso— sino la pregunta práctica de si dos bloques de color se confunden al mirarlos
 * de corrido. Para tonos de catálogo, que están repartidos por la rueda, la diferencia entre las dos
 * medidas no cambia ninguna de las respuestas.
 */
export function colorDistance(a: RgbColor, b: RgbColor): number {
  return Math.sqrt((a.r - b.r) ** 2 + (a.g - b.g) ** 2 + (a.b - b.b) ** 2);
}

/**
 * A partir de qué distancia dos colores de actividad se consideran "muy parecidos" (T-025).
 *
 * Sesenta sobre un máximo de 441. El número está elegido para dos cosas a la vez: que avise de un
 * tono vecino de la misma familia —`#2563eb` contra `#3b82f6` dan 40— y que los cinco tonos de
 * `ACTIVITY_PALETTE` queden todos por encima entre sí, para que la paleta que el módulo sugiere no
 * se advierta a sí misma.
 */
export const SIMILAR_COLOR_DISTANCE = 60;
