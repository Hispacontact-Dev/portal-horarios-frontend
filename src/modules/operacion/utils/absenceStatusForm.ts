// Lógica pura del alta y la edición de un estado de programación no operativo (T-027): qué se
// considera completo, cuándo el nombre ya está tomado y qué cambió respecto de lo que había.
//
// Va acá y no en el hook por la misma razón que `activityForm.ts`: son reglas que se prueban con
// valores, sin montar React ni tocar la red. El hook (`useAbsenceStatusForm`) les pone estado y
// envío.
//
// **El catálogo es global, no por campaña.** `GET /estados-programacion` no toma campaña y el
// índice único del backend no tiene campo de alcance (`database.py:61` lo registra sin
// `scope_field`, al revés que el de actividades). Por eso acá no hay `campaignId` por ningún lado:
// un nombre tomado lo está para todo el módulo.

import type {
  AbsenceStatus,
  AbsenceStatusCreate,
  AbsenceStatusUpdate,
} from "../types/absenceStatus";

/**
 * Los valores del formulario.
 *
 * Son los dos únicos campos que el contrato deja escribir. `counts_for_coverage` **no** está acá a
 * propósito: es constante `false` por regla del brief §9 y el backend lo devuelve como
 * `computed_field`, así que no es un valor que se elija sino un hecho que se informa.
 */
export interface AbsenceStatusFormValues {
  name: string;
  blocks_shifts: boolean;
}

export type AbsenceStatusFormField = keyof AbsenceStatusFormValues;

/** Un mensaje por campo con problema. Un campo sin entrada es un campo sin error. */
export type AbsenceStatusFormErrors = Partial<Record<AbsenceStatusFormField, string>>;

/** Lo que el backend acepta en `name` (`Field(min_length=1, max_length=100)`). */
export const MAX_ABSENCE_STATUS_NAME_LENGTH = 100;

/**
 * Con qué valores nace un estado.
 *
 * `blocks_shifts` arranca en `false`: el caso corriente es el ausentismo que convive con la jornada
 * —un break, un almuerzo— y el que la bloquea entera, como vacaciones, es la excepción que se
 * marca a mano.
 */
export const EMPTY_ABSENCE_STATUS_FORM_VALUES: AbsenceStatusFormValues = {
  name: "",
  blocks_shifts: false,
};

/**
 * Si dos nombres de estado son el mismo para el backend.
 *
 * **Insensible a mayúsculas y sensible a tildes**, que es la collation del índice único de Mongo
 * (`{"locale": "es", "strength": 2}`, en `models/ops_catalog.py:25`): "Permisos" y "permisos" son el
 * mismo nombre, "Permisós" es otro. El servicio además le hace `.strip()` antes de comparar, y de
 * ahí el `trim`.
 *
 * Mismo criterio que `sameActivityName`, y por la misma razón no usa `normalizeSearchText`: esa
 * quita las tildes, que sirve para buscar pero bloquearía un alta que el backend aceptaría.
 */
function sameStatusName(a: string, b: string): boolean {
  return a.trim().toLocaleLowerCase("es") === b.trim().toLocaleLowerCase("es");
}

export interface ValidateAbsenceStatusOptions {
  /**
   * El catálogo ya cargado, para avisar del nombre repetido sin ir a la red.
   *
   * Es un adelanto del 409, no un reemplazo: entre dos pestañas abiertas el catálogo cargado puede
   * estar viejo, y ahí la última palabra la sigue teniendo el servidor.
   */
  siblings: readonly AbsenceStatus[];
  /** El estado que se edita: su propio nombre no choca consigo mismo. */
  editingId?: string;
}

/**
 * Lo que falta o está mal antes de salir a la red.
 *
 * Valida lo que se puede saber sin preguntar: nombre obligatorio, su largo y el nombre ya tomado
 * dentro del catálogo cargado. Lo que solo sabe el servidor llega como error de la respuesta y lo
 * reparte `absenceStatusFormFieldForServerMessage`.
 */
export function validateAbsenceStatusForm(
  values: AbsenceStatusFormValues,
  { siblings, editingId }: ValidateAbsenceStatusOptions,
): AbsenceStatusFormErrors {
  const errors: AbsenceStatusFormErrors = {};

  const name = values.name.trim();
  if (name === "") {
    errors.name = "El nombre del estado es obligatorio";
  } else if (name.length > MAX_ABSENCE_STATUS_NAME_LENGTH) {
    errors.name = `El nombre no puede pasar de ${MAX_ABSENCE_STATUS_NAME_LENGTH} caracteres`;
  } else if (siblings.some((it) => it.id !== editingId && sameStatusName(it.name, name))) {
    errors.name = "Ya existe un estado con ese nombre";
  }

  return errors;
}

/** El cuerpo que espera `POST /estados-programacion`, armado con valores ya validados. */
export function buildAbsenceStatusCreate(
  values: AbsenceStatusFormValues,
): AbsenceStatusCreate {
  return {
    name: values.name.trim(),
    blocks_shifts: values.blocks_shifts,
  };
}

/**
 * Solo lo que cambió, que es lo que `PUT …/{status_id}` espera.
 *
 * El `PUT` es una edición parcial: mandar todo el formulario en cada guardado convertiría cualquier
 * cambio de nombre en una reescritura completa, y de paso llenaría la auditoría de diferencias que
 * no existieron. `is_enabled` nunca sale de acá: retirar o reponer el estado va por
 * `PATCH …/disable` y `…/enable`, que es una acción propia de la fila con su confirmación.
 */
export function buildAbsenceStatusUpdate(
  values: AbsenceStatusFormValues,
  original: AbsenceStatus,
): AbsenceStatusUpdate {
  const changes: AbsenceStatusUpdate = {};

  const name = values.name.trim();
  if (name !== original.name) changes.name = name;

  if (values.blocks_shifts !== original.blocks_shifts) {
    changes.blocks_shifts = values.blocks_shifts;
  }

  return changes;
}

/** Si hay algo que guardar. Un `PUT` sin cambios es una escritura y una entrada de auditoría de más. */
export function hasAbsenceStatusChanges(
  values: AbsenceStatusFormValues,
  original: AbsenceStatus,
): boolean {
  return Object.keys(buildAbsenceStatusUpdate(values, original)).length > 0;
}

/** Los valores del formulario para editar un estado que ya existe. */
export function valuesFromAbsenceStatus(status: AbsenceStatus): AbsenceStatusFormValues {
  return {
    name: status.name,
    blocks_shifts: status.blocks_shifts,
  };
}

/**
 * A qué campo pertenece un error que contestó el backend.
 *
 * El backend manda el motivo como texto, sin nombre de campo, así que la única señal es el mensaje.
 * Acá hay uno solo que cuelga de un campo: el 409 del nombre repetido. El patrón busca "ese nombre"
 * para que dé igual si llega la copia del wrapper ("Ya existe un estado con ese nombre") o la del
 * servicio ("Ya existe un estado de programación con ese nombre").
 *
 * Lo que no coincide devuelve `null` y se muestra como error del formulario, no colgado de un campo
 * que quizá esté bien. Mismo recurso que `activityFormFieldForServerMessage`.
 */
export function absenceStatusFormFieldForServerMessage(
  message: string,
): AbsenceStatusFormField | null {
  return /ese nombre/i.test(message) ? "name" : null;
}
