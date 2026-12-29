// Utilidades puras del módulo.
export { OPS_SECTIONS, isOpsRoute, opsSectionByKey } from "./sections";
export type { OpsSection, OpsSectionKey, ProbeableSectionKey } from "./sections";
export { canReadOpsSection, canWriteOpsSection, opsSectionsForRole } from "./permissions";
export type { OpsCapability } from "./permissions";
export {
  formatDateRangeLabel,
  formatOpsDate,
  formatOpsDayLabel,
  formatOpsWeekday,
  formatSlotLabel,
  formatTimeRangeLabel,
} from "./format";
export {
  isOpsModuleEnabled,
  areOpsMocksEnabled,
  opsMocksLatencyMs,
  opsMocksAgentCount,
} from "./feature-flag";
