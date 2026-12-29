// Lógica pura y derivada del módulo. Nada que toque React ni `fetch`.
export { dayScheduledHours, weekScheduledHours } from "./hours";
export { buildCoverageTable } from "./coverage";
export { EMPTY_DRAFT, applyDraft, dayKey, draftDayKeys, type WeekDraft } from "./draft";
export { MINUTES_PER_HOUR, hourLabelOf, minutesOf } from "./time";
