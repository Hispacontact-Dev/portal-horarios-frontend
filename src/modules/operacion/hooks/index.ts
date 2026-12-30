// Hooks del módulo, construidos sobre `useAsyncResource` / `useAsyncAction`.
export { useOpsPermissions } from "./useOpsPermissions";
export type { OpsPermissions } from "./useOpsPermissions";
export { useOpsSectionProbe } from "./useOpsSectionProbe";
export { useOpsMockSelfCheck } from "./useOpsMockSelfCheck";
export { useCampaigns } from "./useCampaigns";
export { useCampaignActivities } from "./useCampaignActivities";
export type { CampaignActivities } from "./useCampaignActivities";
export { useAgents } from "./useAgents";
export type { UseAgentsOptions } from "./useAgents";
export { useAgentsFilters } from "./useAgentsFilters";
export type { AgentsFilters, AgentsFiltersState } from "./useAgentsFilters";
export { useActivitiesFilters } from "./useActivitiesFilters";
export type { ActivitiesFilters, ActivitiesFiltersState } from "./useActivitiesFilters";
export { useActivityForm } from "./useActivityForm";
export type {
  ActivityFormConfirmation,
  ActivityFormState,
  UseActivityFormOptions,
} from "./useActivityForm";
export { useActivityReorder } from "./useActivityReorder";
export type { ActivityReorderState } from "./useActivityReorder";
export { useCampaignSlotsForm } from "./useCampaignSlotsForm";
export type { CampaignSlotsFormState, UseCampaignSlotsFormOptions } from "./useCampaignSlotsForm";
export { useActivityStatusToggle } from "./useActivityStatusToggle";
export type { ActivityStatusToggleState } from "./useActivityStatusToggle";
export { useAbsenceStatuses } from "./useAbsenceStatuses";
export type { AbsenceStatusesState } from "./useAbsenceStatuses";
export { useAbsenceStatusForm } from "./useAbsenceStatusForm";
export type {
  AbsenceStatusFormState,
  UseAbsenceStatusFormOptions,
} from "./useAbsenceStatusForm";
export { useAbsenceStatusToggle } from "./useAbsenceStatusToggle";
export type { AbsenceStatusToggleState } from "./useAbsenceStatusToggle";
export { useAgentForm } from "./useAgentForm";
export type { AgentFormConfirmation, AgentFormState, UseAgentFormOptions } from "./useAgentForm";
export { useAgentActivityImpact, IMPACT_WEEKS_AHEAD } from "./useAgentActivityImpact";
export { useActivityUsage } from "./useActivityUsage";
export type { ActivityUsage, ActivityUsageState } from "./useActivityUsage";
export type { AgentActivityImpact, AgentActivityImpactState } from "./useAgentActivityImpact";
export { useAgentStatusToggle, nextAgentStatus } from "./useAgentStatusToggle";
export type { AgentStatusToggleState } from "./useAgentStatusToggle";
export { useAgentActivities } from "./useAgentActivities";
export type { AgentActivitiesState } from "./useAgentActivities";
export { useAgentsTable } from "./useAgentsTable";
export type { AgentsTableState } from "./useAgentsTable";
export { useWeekProgram } from "./useWeekProgram";
export { useMySchedule } from "./useMySchedule";
export { useWeekNavigation } from "./useWeekNavigation";
export type { WeekNavigation } from "./useWeekNavigation";
export { useGridSelection } from "./useGridSelection";
export type { GridSelectionHandlers } from "./useGridSelection";
export { useProgramFilters } from "./useProgramFilters";
export type { ProgramFiltersState } from "./useProgramFilters";
export { useProgramDraft } from "./useProgramDraft";
export { useProgramSave } from "./useProgramSave";
export { useProgramSelectors } from "./useProgramSelectors";
export { useProgramShiftApply } from "./useProgramShiftApply";
export type {
  ProgramShiftApplyChoices,
  UseProgramShiftApplyResult,
} from "./useProgramShiftApply";
export { usePublishWeek } from "./usePublishWeek";
export { useAgentBulkFile } from "./useAgentBulkFile";
export type { AgentBulkFileState, UseAgentBulkFileOptions } from "./useAgentBulkFile";
export { useAgentBulkSubmit, AGENT_BULK_BATCH_SIZE } from "./useAgentBulkSubmit";
export type { AgentBulkSubmitState } from "./useAgentBulkSubmit";
export { useActivityClone } from "./useActivityClone";
export type { ActivityCloneOutcome, ActivityCloneState, CloneSource } from "./useActivityClone";
export { useShiftTemplates } from "./useShiftTemplates";
export type { ShiftTemplatesState } from "./useShiftTemplates";
export { useShiftTemplatesFilters } from "./useShiftTemplatesFilters";
export type {
  ShiftTemplatesFilters,
  ShiftTemplatesFiltersState,
} from "./useShiftTemplatesFilters";
export { useShiftTemplateToggle } from "./useShiftTemplateToggle";
export type { ShiftTemplateToggleState } from "./useShiftTemplateToggle";
export { useShiftTemplateForm } from "./useShiftTemplateForm";
export type {
  ShiftTemplateFormState,
  UseShiftTemplateFormOptions,
} from "./useShiftTemplateForm";
export { useShiftTemplatePropagation } from "./useShiftTemplatePropagation";
export type {
  ShiftPropagationApplied,
  ShiftPropagationPreview,
  ShiftTemplatePropagationState,
} from "./useShiftTemplatePropagation";
export { useShiftAssignmentForm } from "./useShiftAssignmentForm";
export type {
  ShiftAssignmentFormState,
  UseShiftAssignmentFormOptions,
} from "./useShiftAssignmentForm";
export { useShiftBulkAssignment } from "./useShiftBulkAssignment";
export type {
  ShiftBulkApplied,
  ShiftBulkAssignmentState,
  ShiftBulkPreview,
} from "./useShiftBulkAssignment";
export { useShiftMatrix } from "./useShiftMatrix";
export type { ShiftMatrixState } from "./useShiftMatrix";
export { useAgentRestDays } from "./useAgentRestDays";
export type { AgentRestDaysState } from "./useAgentRestDays";
export { useWeekRests } from "./useWeekRests";
export type { WeekRestsState } from "./useWeekRests";
export { useRestAssignment } from "./useRestAssignment";
export type { RestAssignmentState, UseRestAssignmentOptions } from "./useRestAssignment";
export { useRestChange } from "./useRestChange";
export type { RestChangeState } from "./useRestChange";
export { useWeekCopy } from "./useWeekCopy";
export type { WeekCopyState } from "./useWeekCopy";
