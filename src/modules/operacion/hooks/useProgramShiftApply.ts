"use client";

import { useCallback, useMemo, useState } from "react";

import { applyShiftToDays, type ApplyShiftToDaysResult } from "../engine/program";
import type { DayProgram, ProgramSegment, WeekProgram } from "../types/program";
import type { ShiftTemplate } from "../types/shift";
import { useShiftTemplates } from "./useShiftTemplates";

/** Lo que hay que elegir antes de poder aplicar un turno a la grilla. */
export interface ProgramShiftApplyChoices {
  templateId: string;
  /** Con qué estado de ausencia se programa el break del turno. */
  breakStatusId: string;
  /** Con qué estado de ausencia se programa el almuerzo. */
  lunchStatusId: string;
}

const NO_CHOICES: ProgramShiftApplyChoices = {
  templateId: "",
  breakStatusId: "",
  lunchStatusId: "",
};

export interface UseProgramShiftApplyResult {
  choices: ProgramShiftApplyChoices;
  setChoice: (field: keyof ProgramShiftApplyChoices, value: string) => void;
  /** Solo las plantillas en circulación: una retirada no se ofrece para aplicar. */
  templates: readonly ShiftTemplate[];
  templatesLoading: boolean;
  templatesError: string | null;
  /** La plantilla elegida, o `null` si todavía no se eligió ninguna. */
  template: ShiftTemplate | null;
  /** Qué falta para poder aplicar, o `null` cuando no falta nada. */
  blockedBy: string | null;
  /** El resultado de la última aplicación, para poder contar qué se perdió. */
  lastResult: ApplyShiftToDaysResult | null;
  applyToDays: (days: readonly DayProgram[]) => void;
}

/**
 * Elegir un turno y aplicarlo a la grilla de la semana (T-039).
 *
 * De la plantilla elegida se usan **solo los descansos**: la jornada de cada agente-día es la que ya
 * tiene asignada (`day.shift`), no la de la plantilla. Es lo que hace que aplicar un turno no pueda
 * contradecir lo que asignaron T-036 y T-037.
 *
 * Los dos estados de ausencia se eligen a mano porque no hay forma de deducirlos: el catálogo de
 * estados no tiene con qué distinguir cuál es el break y cuál el almuerzo (ver `ShiftBreakStatusIds`).
 * Solo se piden los que la plantilla **usa**: un turno sin descansos no obliga a elegir ninguno.
 *
 * Lo aplicado va al **borrador**, no al servidor: lo que la grilla genera se mira, se ajusta y se
 * guarda día por día con la escritura que ya existe.
 */
export function useProgramShiftApply(
  week: WeekProgram | null,
  setDaySegments: (day: DayProgram, segments: ProgramSegment[]) => void,
): UseProgramShiftApplyResult {
  const { templates: allTemplates, isLoading, error } = useShiftTemplates();
  const [choices, setChoices] = useState<ProgramShiftApplyChoices>(NO_CHOICES);
  const [lastResult, setLastResult] = useState<ApplyShiftToDaysResult | null>(null);

  const templates = useMemo(
    () => allTemplates.filter((it) => it.is_enabled),
    [allTemplates],
  );

  const template = useMemo(
    () => templates.find((it) => it.id === choices.templateId) ?? null,
    [templates, choices.templateId],
  );

  const setChoice = useCallback((field: keyof ProgramShiftApplyChoices, value: string) => {
    setChoices((current) => ({ ...current, [field]: value }));
    // El resultado anterior deja de describir lo que se va a aplicar, así que se retira en vez de
    // quedar colgado debajo de otros valores.
    setLastResult(null);
  }, []);

  const needsBreak = template?.breaks.some((it) => it.kind === "break") ?? false;
  const needsLunch = template?.breaks.some((it) => it.kind === "lunch") ?? false;

  const blockedBy =
    template === null
      ? "Elegí el turno que querés aplicar."
      : needsBreak && choices.breakStatusId === ""
        ? "Elegí con qué estado se programa el break de este turno."
        : needsLunch && choices.lunchStatusId === ""
          ? "Elegí con qué estado se programa el almuerzo de este turno."
          : null;

  const applyToDays = useCallback(
    (days: readonly DayProgram[]) => {
      if (week === null || template === null) return;

      const result = applyShiftToDays(days, {
        breaks: template.breaks,
        statusIds: { break: choices.breakStatusId, lunch: choices.lunchStatusId },
        range: { start: week.operating_start, end: week.operating_end },
        slotMinutes: week.slot_minutes,
      });

      for (const applied of result.applied) {
        setDaySegments(applied.day, applied.segments);
      }
      setLastResult(result);
    },
    [week, template, choices.breakStatusId, choices.lunchStatusId, setDaySegments],
  );

  return {
    choices,
    setChoice,
    templates,
    templatesLoading: isLoading,
    templatesError: error?.message ?? null,
    template,
    blockedBy,
    lastResult,
    applyToDays,
  };
}
