// Utilidades puras del módulo.
export {
  OPS_SECTIONS,
  isOpsRoute,
  opsSectionByKey,
  opsSectionOfPath,
  sectionUsesCampaign,
} from "./sections";
export type { OpsSection, OpsSectionKey, ProbeableSectionKey } from "./sections";
export { canReadOpsSection, canWriteOpsSection, opsSectionsForRole } from "./permissions";
export type { OpsCapability } from "./permissions";
export {
  agentsLabel,
  agree,
  formatDateRangeLabel,
  formatOpsDate,
  formatOpsDayLabel,
  formatOpsWeekday,
  formatSlotLabel,
  formatTimeRangeLabel,
} from "./format";
export {
  DEFAULT_AGENT_SORT,
  nextAgentSort,
  sortAgents,
} from "./agentsTable";
export type { AgentSort, AgentSortColumn, SortDirection } from "./agentsTable";
export {
  AGENT_STATUS_FILTER_LABELS,
  AGENT_STATUS_FILTERS,
  DEFAULT_AGENT_STATUS_FILTER,
  filterAgents,
  isAgentStatusFilter,
  matchesAgentSearch,
  matchesAgentStatus,
  normalizeSearchText,
} from "./agentsFilters";
export type { AgentClientFilters, AgentStatusFilter } from "./agentsFilters";
export {
  ACTIVITY_STATUS_FILTER_LABELS,
  ACTIVITY_STATUS_FILTERS,
  countAgentsByActivity,
  DEFAULT_ACTIVITY_STATUS_FILTER,
  filterActivities,
  isActivityStatusFilter,
  matchesActivitySearch,
  moveActivityInOrder,
  sortActivitiesByOrder,
} from "./activitiesFilters";
export type { ActivityClientFilters, ActivityStatusFilter } from "./activitiesFilters";
export {
  activityColorForPicker,
  activityColorWarnings,
  activityFormFieldForServerMessage,
  buildActivityCreate,
  buildActivityUpdate,
  DEFAULT_ACTIVITY_COLOR,
  EMPTY_ACTIVITY_FORM_VALUES,
  hasActivityChanges,
  MAX_ACTIVITY_NAME_LENGTH,
  validateActivityForm,
  valuesFromActivity,
} from "./activityForm";
export {
  buildCampaignSlotsUpdate,
  campaignSlotsFieldForServerMessage,
  campaignSlotsImpact,
  campaignSlotsSummary,
  DEFAULT_CAMPAIGN_SLOTS,
  hasCampaignSlotsChanges,
  INVALID_RANGE_MESSAGE,
  SLOT_MINUTES_OPTIONS,
  validateCampaignSlotsForm,
  valuesFromCampaign,
} from "./campaignSlotsForm";
export type {
  CampaignSlotsFormErrors,
  CampaignSlotsFormField,
  CampaignSlotsFormValues,
  CampaignSlotsImpact,
  CampaignSlotsSummary,
} from "./campaignSlotsForm";
export {
  absenceStatusFormFieldForServerMessage,
  buildAbsenceStatusCreate,
  buildAbsenceStatusUpdate,
  EMPTY_ABSENCE_STATUS_FORM_VALUES,
  hasAbsenceStatusChanges,
  MAX_ABSENCE_STATUS_NAME_LENGTH,
  validateAbsenceStatusForm,
  valuesFromAbsenceStatus,
} from "./absenceStatusForm";
export type {
  AbsenceStatusFormErrors,
  AbsenceStatusFormField,
  AbsenceStatusFormValues,
} from "./absenceStatusForm";
export type {
  ActivityColorWarning,
  ActivityFormErrors,
  ActivityFormField,
  ActivityFormValues,
} from "./activityForm";
export {
  agentFormFieldForServerMessage,
  buildAgentCreate,
  EMPTY_AGENT_FORM_VALUES,
  MAX_WEEKLY_HOURS,
  MIN_WEEKLY_HOURS,
  parseWeeklyHours,
  validateAgentForm,
  valuesFromAgent,
  buildAgentUpdate,
  hasAgentChanges,
  removedActivityIds,
} from "./agentForm";
export type { AgentFormErrors, AgentFormField, AgentFormValues } from "./agentForm";
export {
  ACTIVITY_SEPARATOR,
  AGENT_TEMPLATE_HEADERS,
  activitiesBreakingSeparator,
  agentTemplateFilename,
  agentTemplateRows,
} from "./agentBulkTemplate";
export {
  isOpsModuleEnabled,
  areOpsMocksEnabled,
  opsMocksLatencyMs,
  opsMocksAgentCount,
} from "./feature-flag";
export { parseCsv } from "./csvRead";
export type { CsvRow, CsvTable } from "./csvRead";
export { comparableText, readAgentBulkFile, validateAgentBulkRow } from "./agentBulkRead";
export type {
  AgentBulkCells,
  AgentBulkContext,
  AgentBulkFileReport,
  AgentBulkIssue,
  AgentBulkIssueLevel,
  AgentBulkRowReport,
  AgentBulkSummary,
  AgentTemplateColumn,
} from "./agentBulkRead";
export {
  AGENT_FAILURES_HEADERS,
  agentBulkFailureRows,
  agentBulkFailuresFilename,
  collectAgentBulkFailures,
} from "./agentBulkFailures";
export type {
  AgentBulkFailure,
  AgentBulkFailureOrigin,
  AgentBulkFailuresInput,
} from "./agentBulkFailures";
export {
  buildClonePlan,
  candidatesFromCampaign,
  candidatesFromTemplate,
} from "./activityClone";
export type {
  CloneCandidate,
  CloneOmission,
  CloneOmissionReason,
  ClonePlan,
} from "./activityClone";
export {
  DEFAULT_SHIFT_TEMPLATE_STATUS_FILTER,
  SHIFT_TEMPLATE_STATUS_FILTERS,
  SHIFT_TEMPLATE_STATUS_FILTER_LABELS,
  filterShiftTemplates,
  formatShiftDuration,
  formatShiftWeekdayInitials,
  isShiftTemplateStatusFilter,
  matchesShiftTemplateSearch,
  shiftTemplateDurationMinutes,
  shiftWeekdaysInOrder,
  sortShiftTemplatesByName,
} from "./shiftTemplatesFilters";
export type {
  ShiftTemplateClientFilters,
  ShiftTemplateStatusFilter,
} from "./shiftTemplatesFilters";
export {
  EMPTY_SHIFT_TEMPLATE_FORM_VALUES,
  MAX_SHIFT_TEMPLATE_NAME_LENGTH,
  buildShiftTemplateCreate,
  hasWeekday,
  isTimeOfDay,
  operatingRangeWarning,
  shiftChangedFromTemplate,
  shiftTemplateFormFieldForServerMessage,
  shiftTemplateNameError,
  suggestedCopyName,
  toggleWeekday,
  valuesFromShiftTemplate,
  validateShiftTemplateForm,
} from "./shiftTemplateForm";
export type {
  OperatingRange,
  ShiftTemplateFormErrors,
  ShiftTemplateFormField,
  ShiftTemplateFormValues,
  ValidateShiftTemplateOptions,
} from "./shiftTemplateForm";
export {
  PROPAGATION_WEEKS,
  emptyPropagationValues,
  mergeShiftAssignmentResults,
  propagationRangeOf,
  propagationWeekStarts,
  shiftPropagationOutcome,
  summarizePropagation,
  validatePropagation,
  weekShiftPropagation,
} from "./shiftTemplatePropagation";
export type {
  AgentOutsideActivities,
  DatePropagation,
  PropagationRange,
  ShiftPropagationOutcome,
  ShiftPropagationSummary,
  ShiftPropagationTarget,
  ShiftTemplatePropagationErrors,
  ShiftTemplatePropagationField,
  ShiftTemplatePropagationValues,
  ShiftTemplateScope,
  SkippedDateCount,
  SkippedReasonCount,
  WeekShiftPropagation,
} from "./shiftTemplatePropagation";
export {
  EMPTY_SHIFT_ASSIGNMENT_FORM_VALUES,
  applyShiftTemplate,
  buildTemplateFromAssignment,
  selectedTemplateId,
  assignmentOperatingRangeWarning,
  assignmentRestDaysWarning,
  assignmentWeeklyHours,
  buildShiftAssignmentInput,
  contractedHoursNotice,
  formatHours,
  formatWeekdayList,
  shiftAssignmentOutcome,
  validateShiftAssignmentForm,
  weekEndOf,
} from "./shiftAssignmentForm";
export type {
  ShiftAssignmentFormErrors,
  ShiftAssignmentFormField,
  ShiftAssignmentFormValues,
  ShiftAssignmentOutcome,
  ValidateShiftAssignmentOptions,
} from "./shiftAssignmentForm";
export {
  MAX_BULK_WEEKS,
  NO_SHIFT_VALUE,
  buildBulkAssignmentInput,
  bulkOperatingRangeWarning,
  bulkWeeklyHours,
  bulkWeekStarts,
  emptyBulkPattern,
  emptyBulkValues,
  patternDayCount,
  patternFromTemplate,
  patternGroups,
  validateBulkAssignment,
} from "./shiftBulkAssignment";
export type {
  ShiftBulkAssignmentErrors,
  ShiftBulkAssignmentField,
  ShiftBulkAssignmentValues,
  ShiftPatternGroup,
} from "./shiftBulkAssignment";
export {
  buildMatrixAssignmentInput,
  buildShiftMatrix,
  datesForTemplate,
  matrixAssignmentLabel,
  matrixRemovalLabel,
} from "./shiftMatrix";
export type {
  ShiftMatrix,
  ShiftView,
  ShiftMatrixCell,
  ShiftMatrixCellKind,
  ShiftMatrixRow,
} from "./shiftMatrix";
export {
  buildHoursSummaries,
  countUnknownContracts,
  formatHoursDifference,
  hasHoursDifference,
  hoursDifferenceKind,
  rowShiftHours,
  rowsWithHoursDifference,
} from "./shiftHoursSummary";
export type { AgentHoursSummary, HoursDifferenceKind } from "./shiftHoursSummary";
export { buildShiftWeekIssues } from "./shiftWeekIssues";
export type {
  ShiftIssueRule,
  ShiftIssueSeverity,
  ShiftWeekIssue,
  ShiftWeekIssues,
  ShiftWeekIssuesOptions,
} from "./shiftWeekIssues";
export {
  buildRestMatrix,
  defaultRestStatus,
  restCellBlock,
  restColumnLabel,
  restKey,
} from "./restMatrix";
export type { RestMatrix, RestMatrixCell, RestMatrixRow, RestView } from "./restMatrix";
export {
  buildRestBulkInput,
  buildRestBulkPlan,
  restBulkResultLabel,
} from "./restBulkAssignment";
export type {
  RestBulkAgent,
  RestBulkExclusion,
  RestBulkPlan,
  RestBulkValues,
} from "./restBulkAssignment";
export { restChangeImpact, restDayOptions } from "./restChange";
export type { CoverageShift, RestChangeImpact, RestDayOption } from "./restChange";
export {
  initialWeekCopyValues,
  weekCopyCountsLabel,
  weekCopyInput,
  weekCopyProblem,
  withRestAdjustment,
} from "./weekCopy";
export type { WeekCopyValues } from "./weekCopy";
export { CROWDED_REST_SHARE, buildRestWeekIssues } from "./restWeekIssues";
export type {
  CrowdedRestDay,
  RestAgentIssue,
  RestIssueRule,
  RestWeekIssues,
} from "./restWeekIssues";
export { moveSelection, selectionBounds } from "./gridSelection";
export type { GridCellPosition, GridSelection, GridSelectionBounds } from "./gridSelection";
export {
  daysFromParams,
  daysToParams,
  filterDates,
  filterProgramRows,
  toggleDay,
} from "./programFilters";
export type { ProgramDaysFilter, ProgramGridFilters } from "./programFilters";
export { cellConflict, type CellConflictRules, type ContentRules } from "./cellConflict";
export { fitsSlots, programGridRows, slotHourGroups } from "./programGrid";
export type { ProgramGridRow, SlotHourGroup } from "./programGrid";
