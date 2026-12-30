// Lógica pura y derivada del módulo. Nada que toque React ni `fetch`.
export { dayScheduledHours, weekScheduledHours } from "./hours";
export { buildCoverageTable } from "./coverage";
export {
  NO_SLOT,
  buildSlots,
  durationMinutes,
  isAlignedToSlot,
  overlaps,
  overlapsMinutes,
  slotAt,
  slotCount,
  slotIndexOf,
} from "./slots";
export { EMPTY_DRAFT, applyDraft, dayKey, draftDayKeys, type WeekDraft } from "./draft";
export {
  applyShiftToDay,
  applyShiftToDays,
  buildDayCells,
  restContent,
  type AppliedDay,
  type ApplyShiftOptions,
  type ApplyShiftResult,
  type ApplyShiftToDaysResult,
  type DayGridCell,
  type ShiftBreakStatusIds,
} from "./program";
export { paintRange, sameCellContent } from "./paint";
export { MINUTES_PER_HOUR, hourLabelOf, minutesOf, timeOf } from "./time";
export { DAYS_PER_WEEK, weekDatesOf, weekNumberOf, weekStartOf } from "./week";
export { weekActivityImpact, weekActivityUsage } from "./impact";
export type { WeekActivityImpact, WeekActivityUsage } from "./impact";
