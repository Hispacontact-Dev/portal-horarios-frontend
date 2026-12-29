// Actividad: el concepto ÚNICO que identifica qué hace el agente en cada franja de su jornada
// (brief §2 y regla explícita de §8). Configurable por campaña, con color configurable.
//
// Rige el concepto único de ACTIVIDAD (T-001 §2.2): lo que el agente puede hacer se expresa como
// actividades habilitadas en `Agent.allowed_activity_ids`, nunca como un campo aparte. El chequeo
// mecánico de T-001 §2.3 vigila esa regla sobre todo `src/`, así que acá no se nombran los términos
// descartados ni siquiera para prohibirlos: el grep no distingue un comentario de un identificador.

import { z } from "zod";

import { auditFieldsSchema, hexColorSchema } from "./primitives";

export const activitySchema = auditFieldsSchema.extend({
  id: z.string(),
  // La actividad pertenece a una campaña: la relación se guarda de este lado y no como una lista
  // en `Campaign`, para que no haya dos fuentes de verdad del mismo vínculo.
  campaign_id: z.string(),
  name: z.string(),
  // Dato de negocio que llega del backend, no un token del tema: es la única excepción sancionada
  // al hex en componentes (T-001 §2.3). La lectura queda tolerante —`z.string()` y no
  // `hexColorSchema`— porque el backend devuelve `""` para los documentos guardados antes de que
  // validara el formato; ahí la UI aplica un neutro de respaldo con texto de contraste calculado.
  color: z.string(),
  // `true` en las actividades operativas, que son las que suman en la cobertura (brief §9). Misma
  // clave que en `AbsenceStatus`, para que el motor de cobertura lea un solo nombre de campo.
  counts_for_coverage: z.boolean(),
  // La posición de la actividad dentro del catálogo de su campaña (T-026): define el orden en la
  // tabla de configuración, en la leyenda y en las filas de la cobertura. Lo asigna el backend —el
  // alta nace al final y reordenar es una operación propia—, así que no aparece en ningún input de
  // acá abajo.
  //
  // Estricto y no tolerante como `color`: `ActivityOut.sort_order` tiene default `0` en el backend,
  // así que la respuesta siempre trae un entero aunque el documento guardado no tenga el campo.
  sort_order: z.number().int(),
  is_enabled: z.boolean(),
});

export type Activity = z.infer<typeof activitySchema>;

// El cuerpo de `PATCH /campanas/{campaign_id}/actividades/orden`: la posición de cada id en la
// lista **es** su `sort_order`. No se mandan números —el backend los numera 0, 1, 2…—, para que no
// queden huecos ni empates que después haya que interpretar.
export const activityOrderSchema = z.object({
  activity_ids: z.array(z.string()).min(1, "Hay que mandar al menos una actividad"),
});

export type ActivityOrder = z.infer<typeof activityOrderSchema>;

export const activityCreateSchema = z.object({
  campaign_id: z.string(),
  name: z.string().min(1, "El nombre de la actividad es obligatorio"),
  // Estricto al escribir: el backend responde 422 a cualquier otra cosa, así que el color inválido
  // se detiene en el formulario y no sale a la red.
  color: hexColorSchema,
  counts_for_coverage: z.boolean(),
});

export type ActivityCreate = z.infer<typeof activityCreateSchema>;

// `campaign_id` queda fuera a propósito: mover una actividad de campaña dejaría huérfanas las
// celdas ya programadas con ella. Si alguna vez se necesita, es una operación propia, no un parche.
export const activityUpdateSchema = activityCreateSchema.omit({ campaign_id: true }).partial();

export type ActivityUpdate = z.infer<typeof activityUpdateSchema>;
