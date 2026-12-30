// Copiar una semana a otra y rotar sus descansos (T-047, brief §7).
//
// Contrato: `backlog/ACUERDO-T005-CONTRATO-OPERACION.md` §14, en el repo del backend.

import { z } from "zod";

import { isoDateSchema, timeOfDaySchema } from "./primitives";

/** Lo que se puede elegir copiar: turnos, descansos y la programación por franjas. */
export const weekCopyPartSchema = z.enum(["shifts", "rests", "activities"]);

export type WeekCopyPart = z.infer<typeof weekCopyPartSchema>;

/** Un descanso puesto a mano: le gana a la rotación. `source_date` es lo que lo identifica. */
export const restDateAdjustmentSchema = z.object({
  agent_id: z.string(),
  source_date: isoDateSchema,
  target_date: isoDateSchema,
});

export type RestDateAdjustment = z.infer<typeof restDateAdjustmentSchema>;

export const weekCopyInputSchema = z.object({
  campaign_id: z.string(),
  source_week_start: isoDateSchema,
  target_week_start: isoDateSchema,
  include: z.array(weekCopyPartSchema).min(1, "Hay que elegir al menos una cosa para copiar"),
  /** Cuántos días se corren los descansos, dando la vuelta dentro de la semana. */
  rest_shift_days: z.number().int().min(0).max(6),
  rest_dates: z.array(restDateAdjustmentSchema),
  /** Sin esto, un destino con datos es un 409. */
  replace: z.boolean(),
  /** Devuelve lo que haría sin escribir nada: es la revisión. */
  dry_run: z.boolean(),
});

export type WeekCopyInput = z.infer<typeof weekCopyInputSchema>;

export const weekCopyCountsSchema = z.object({
  shifts: z.number().int().nonnegative(),
  rests: z.number().int().nonnegative(),
  day_programs: z.number().int().nonnegative(),
});

export type WeekCopyCounts = z.infer<typeof weekCopyCountsSchema>;

export const weekCopyRestMoveSchema = z.object({
  agent_id: z.string(),
  full_name: z.string(),
  source_date: isoDateSchema,
  target_date: isoDateSchema,
  /** Si ese día tiene turno: descansar un día sin turno no libera a nadie. */
  has_shift: z.boolean(),
});

export type WeekCopyRestMove = z.infer<typeof weekCopyRestMoveSchema>;

export const weekCopyResultSchema = weekCopyCountsSchema.extend({
  campaign_id: z.string(),
  source_week_start: isoDateSchema,
  target_week_start: isoDateSchema,
  /** `false` en la revisión. */
  applied: z.boolean(),
  /** Lo que ya había en el destino y se reemplaza. */
  replaced: weekCopyCountsSchema,
  rest_moves: z.array(weekCopyRestMoveSchema),
  /** Días que dejaron de descansar y reciben el turno del nuevo día de descanso (`from_date`). */
  filled_shifts: z.array(
    z.object({
      agent_id: z.string(),
      full_name: z.string(),
      date: isoDateSchema,
      from_date: isoDateSchema,
      start: timeOfDaySchema,
      end: timeOfDaySchema,
    }),
  ),
  /** Días que dejaron de descansar y quedan sin turno. */
  days_without_shift: z.array(
    z.object({ agent_id: z.string(), full_name: z.string(), date: isoDateSchema }),
  ),
  skipped: z.array(
    z.object({
      agent_id: z.string(),
      full_name: z.string(),
      /** `null` cuando se saltea el agente entero. */
      skipped_date: isoDateSchema.nullable(),
      reason: z.string(),
    }),
  ),
});

export type WeekCopyResult = z.infer<typeof weekCopyResultSchema>;
