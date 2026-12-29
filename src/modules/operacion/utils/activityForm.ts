// Lógica pura del alta y la edición de una actividad (T-024): qué se considera completo, cuándo el
// nombre ya está tomado y qué cambió respecto de lo que había.
//
// Va acá y no en el hook por la misma razón que `agentForm.ts`: son reglas que se prueban con
// valores, sin montar React ni tocar la red. El hook (`useActivityForm`) les pone estado y envío.

import {
  colorDistance,
  meetsContrastFloor,
  parseHexColor,
  MIN_TEXT_CONTRAST,
  SIMILAR_COLOR_DISTANCE,
} from "../theme/contrast";
import { ACTIVITY_PALETTE } from "../theme/palette";
import type { Activity, ActivityCreate, ActivityUpdate } from "../types/activity";

/**
 * Los valores del formulario.
 *
 * `color` es texto porque es lo que se tipea y lo que hay que poder mostrar de vuelta a medio
 * escribir: `"#2563e"` no es un color todavía, pero es un estado legítimo del campo.
 * `counts_for_coverage` es booleano porque su control es un interruptor, no un `<input>` de texto.
 */
export interface ActivityFormValues {
  name: string;
  color: string;
  counts_for_coverage: boolean;
}

export type ActivityFormField = keyof ActivityFormValues;

/** Un mensaje por campo con problema. Un campo sin entrada es un campo sin error. */
export type ActivityFormErrors = Partial<Record<ActivityFormField, string>>;

/** Lo que el backend acepta en `name` (`Field(min_length=1, max_length=100)`). */
export const MAX_ACTIVITY_NAME_LENGTH = 100;

/**
 * Con qué color nace una actividad.
 *
 * Sale de la paleta de T-009, que existe justamente para que Planeación tenga de dónde elegir. El
 * campo no arranca vacío porque un hex vacío no es un color: el formulario tendría que abrirse ya
 * en error, y la vista previa no tendría nada que mostrar.
 */
export const DEFAULT_ACTIVITY_COLOR = ACTIVITY_PALETTE[0].hex;

export const EMPTY_ACTIVITY_FORM_VALUES: ActivityFormValues = {
  name: "",
  color: DEFAULT_ACTIVITY_COLOR,
  // Las actividades operativas son lo normal del catálogo; la que no suma en cobertura es la
  // excepción, y por eso es la que la tabla destaca.
  counts_for_coverage: true,
};

/** La regla de escritura del hex, la misma que `hexColorSchema` aplica antes de salir a la red. */
const HEX_PATTERN = /^#[0-9a-f]{6}$/i;

/**
 * El valor que entiende un `<input type="color">`: siempre un `#rrggbb` pintable.
 *
 * El control nativo no acepta otra cosa —un hex a medio tipear, o la forma corta `#abc`, le llegan
 * como negro—, así que mientras el campo de texto va por la mitad el selector muestra el color por
 * omisión en vez de saltar al negro y de vuelta. **No cambia lo que se guarda:** lo que se guarda
 * es siempre lo que dice el campo de texto, que es el que valida `validateActivityForm`.
 *
 * Vive acá y no en el componente para que la regla del hex completo siga siendo una sola
 * (`HEX_PATTERN`) y no se duplique en la vista.
 */
export function activityColorForPicker(color: string): string {
  const value = color.trim().toLowerCase();
  return HEX_PATTERN.test(value) ? value : DEFAULT_ACTIVITY_COLOR;
}

/**
 * Si dos nombres de actividad son el mismo para el backend.
 *
 * **Insensible a mayúsculas y sensible a tildes**, que es la collation del índice único de Mongo
 * (`{"locale": "es", "strength": 2}`) y lo que fija el acuerdo del contrato: "Ventas" y "ventas" son
 * el mismo nombre, "Ventás" es otro. El servicio además le hace `.strip()` antes de comparar, y de
 * ahí el `trim`.
 *
 * Por eso **no** se usa `normalizeSearchText`: esa quita las tildes, que sirve para buscar pero no
 * para decidir si un nombre está tomado —bloquearía "Campaña" por existir "Campana", un alta que el
 * backend aceptaría—. Mismo criterio que `comparableName` en `mocks/store.ts`.
 */
export function sameActivityName(a: string, b: string): boolean {
  return a.trim().toLocaleLowerCase("es") === b.trim().toLocaleLowerCase("es");
}

export interface ValidateActivityOptions {
  /**
   * El catálogo de la campaña, para avisar del nombre repetido sin ir a la red.
   *
   * Es un adelanto del 409, no un reemplazo: entre dos pestañas abiertas el catálogo cargado puede
   * estar viejo, y ahí la última palabra la sigue teniendo el servidor.
   */
  siblings: readonly Activity[];
  /** La actividad que se edita: su propio nombre no choca consigo mismo. */
  editingId?: string;
}

/**
 * Lo que falta o está mal antes de salir a la red.
 *
 * Valida lo que se puede saber sin preguntar: nombre obligatorio, su largo, el formato del hex y el
 * nombre ya tomado dentro del catálogo cargado. Lo que solo sabe el servidor —si la campaña sigue
 * habilitada, o si otra pestaña acaba de crear ese mismo nombre— llega como error de la respuesta y
 * lo reparte `activityFormFieldForServerMessage`.
 */
export function validateActivityForm(
  values: ActivityFormValues,
  { siblings, editingId }: ValidateActivityOptions,
): ActivityFormErrors {
  const errors: ActivityFormErrors = {};

  const name = values.name.trim();
  if (name === "") {
    errors.name = "El nombre de la actividad es obligatorio";
  } else if (name.length > MAX_ACTIVITY_NAME_LENGTH) {
    errors.name = `El nombre no puede pasar de ${MAX_ACTIVITY_NAME_LENGTH} caracteres`;
  } else if (
    siblings.some((it) => it.id !== editingId && sameActivityName(it.name, name))
  ) {
    errors.name = "Ya existe una actividad con ese nombre en la campaña";
  }

  if (!HEX_PATTERN.test(values.color.trim())) {
    errors.color = "El color debe ser un hex de la forma #RRGGBB";
  }

  return errors;
}

/**
 * El cuerpo que espera `POST /campanas/{id}/actividades`, armado con valores ya validados.
 *
 * La campaña entra como parámetro y no como un campo más del formulario: la actividad se crea en la
 * campaña activa del módulo (T-022), que no se elige acá. El backend rechaza con 422 si el
 * `campaign_id` del cuerpo no coincide con el de la ruta, y el wrapper arma la ruta con este mismo
 * valor, así que no hay dos fuentes del id.
 */
export function buildActivityCreate(
  values: ActivityFormValues,
  campaignId: string,
): ActivityCreate {
  return {
    campaign_id: campaignId,
    name: values.name.trim(),
    color: values.color.trim().toLowerCase(),
    counts_for_coverage: values.counts_for_coverage,
  };
}

/**
 * Solo lo que cambió, que es lo que `PUT …/{activity_id}` espera.
 *
 * El `PUT` es una edición parcial: mandar todo el formulario en cada guardado convertiría cualquier
 * cambio de color en una reescritura completa, y de paso llenaría la auditoría de diferencias que
 * no existieron. `is_enabled` nunca sale de acá: activar y desactivar va por `PATCH …/disable` y
 * `…/enable`, que es una acción propia de la fila con su confirmación.
 */
export function buildActivityUpdate(
  values: ActivityFormValues,
  original: Activity,
): ActivityUpdate {
  const changes: ActivityUpdate = {};

  const name = values.name.trim();
  if (name !== original.name) changes.name = name;

  const color = values.color.trim().toLowerCase();
  if (color !== original.color) changes.color = color;

  if (values.counts_for_coverage !== original.counts_for_coverage) {
    changes.counts_for_coverage = values.counts_for_coverage;
  }

  return changes;
}

/** Si hay algo que guardar. Un `PUT` sin cambios es una escritura y una entrada de auditoría de más. */
export function hasActivityChanges(values: ActivityFormValues, original: Activity): boolean {
  return Object.keys(buildActivityUpdate(values, original)).length > 0;
}

/**
 * Los valores del formulario para editar una actividad que ya existe.
 *
 * Un `color` vacío —los documentos guardados antes de que el backend validara el formato— se abre
 * con el color por omisión y no con el campo en blanco: la edición no puede guardar un hex
 * inválido, así que abrirla ya en error solo escondería que lo que hay que hacer es elegir un
 * color. La vista previa muestra desde el primer render lo que se va a guardar.
 */
export function valuesFromActivity(activity: Activity): ActivityFormValues {
  return {
    name: activity.name,
    color: activity.color === "" ? DEFAULT_ACTIVITY_COLOR : activity.color,
    counts_for_coverage: activity.counts_for_coverage,
  };
}

/**
 * A qué campo pertenece un error que contestó el backend.
 *
 * El backend manda el motivo como texto, sin nombre de campo, así que la única señal es el mensaje.
 * Son dos los que cuelgan de un campo:
 *
 * - 409 "Ya existe una actividad con ese nombre en la campaña" → nombre
 * - 422 "El color debe ser un hex de la forma #RRGGBB" → color
 *
 * Lo que no coincide con ninguno devuelve `null` y se muestra como error del formulario, no colgado
 * de un campo que quizá esté bien: el 422 de la campaña deshabilitada no es culpa de nada que se
 * haya tipeado acá. Mismo recurso que `agentFormFieldForServerMessage`.
 */
const SERVER_MESSAGE_FIELDS: ReadonlyArray<{ field: ActivityFormField; pattern: RegExp }> = [
  { field: "name", pattern: /ese nombre/i },
  { field: "color", pattern: /color/i },
];

export function activityFormFieldForServerMessage(message: string): ActivityFormField | null {
  const match = SERVER_MESSAGE_FIELDS.find((it) => it.pattern.test(message));
  return match?.field ?? null;
}

/**
 * Lo que conviene mirar antes de guardar, sin impedir guardar (T-025).
 *
 * Es una categoría distinta de `ActivityFormErrors`, y la diferencia no es de tono sino de efecto:
 * un error corta el envío porque el backend lo iba a rechazar igual; una advertencia no, porque el
 * backend acepta cualquier `#RRGGBB` y el único que puede juzgar si un color de marca vale la pena
 * es quien configura la campaña. Lo que la tarea pide es que nadie guarde un color ilegible **sin
 * haberlo visto advertido**, no que no pueda guardarlo.
 *
 * Por eso tampoco cuelgan del campo como los errores: van juntas al lado de la vista previa, que es
 * donde se ve el problema del que hablan.
 */
export interface ActivityColorWarning {
  /** Para la clave de React y para poder distinguirlas sin comparar el texto. */
  kind: "contrast" | "similar";
  message: string;
}

/**
 * La actividad de la campaña cuyo color más se confunde con el que se está eligiendo.
 *
 * Devuelve la **más parecida** y no la primera que cruce el umbral: si hay dos cerca, la que
 * importa nombrar es la que peor se va a distinguir. Un `color` vacío —los documentos guardados
 * antes de que el backend validara el formato— no entra en la comparación: en la grilla esa
 * actividad se pinta con el neutro de respaldo, así que no se confunde con ningún color elegido.
 *
 * **No filtra por `is_enabled`**, igual que la comprobación del nombre repetido: una actividad
 * retirada del catálogo sigue pintada en las celdas que ya se programaron con ella, y ahí la
 * confusión es la misma.
 */
function mostSimilarSibling(
  color: string,
  siblings: readonly Activity[],
  editingId?: string,
): Activity | undefined {
  const rgb = parseHexColor(color);
  if (rgb === null) return undefined;

  let closest: { activity: Activity; distance: number } | undefined;
  for (const sibling of siblings) {
    if (sibling.id === editingId) continue;
    const other = parseHexColor(sibling.color);
    if (other === null) continue;
    const distance = colorDistance(rgb, other);
    if (distance >= SIMILAR_COLOR_DISTANCE) continue;
    if (closest === undefined || distance < closest.distance) {
      closest = { activity: sibling, distance };
    }
  }
  return closest?.activity;
}

/**
 * Las advertencias del color elegido: que no se lea, y que se confunda con otra actividad.
 *
 * Las dos pueden salir a la vez —un gris medio es ilegible y además se parece a cualquier otro
 * gris— y no se excluyen: son dos problemas distintos de la misma celda.
 *
 * Un hex mal escrito no genera ninguna: eso ya es error del campo y lo dice `validateActivityForm`.
 */
export function activityColorWarnings(
  values: ActivityFormValues,
  { siblings, editingId }: ValidateActivityOptions,
): ActivityColorWarning[] {
  const color = values.color.trim();

  // Un hex incompleto o en forma corta (`#abc`) ya es **error** del campo: lo dice `HEX_PATTERN` en
  // `validateActivityForm`, que exige las seis cifras porque es lo que acepta el backend. Advertir
  // encima sobre su contraste sería decir dos cosas distintas del mismo problema, y la forma corta
  // sí parsea, así que sin esta guarda la advertencia saldría igual.
  if (!HEX_PATTERN.test(color)) return [];

  const warnings: ActivityColorWarning[] = [];

  if (!meetsContrastFloor(color)) {
    warnings.push({
      kind: "contrast",
      message: `Con este color el nombre no llega al contraste mínimo (${MIN_TEXT_CONTRAST}:1) ni en claro ni en oscuro: la celda va a costar de leer en la grilla.`,
    });
  }

  const similar = mostSimilarSibling(color, siblings, editingId);
  if (similar !== undefined) {
    warnings.push({
      kind: "similar",
      message: `Es casi el mismo color que «${similar.name}»: en la grilla las dos actividades se van a confundir.`,
    });
  }

  return warnings;
}
