// Utilidades puras del módulo.
export { OPS_SECTIONS, isOpsRoute, opsSectionByKey } from "./sections";
export type { OpsSection, OpsSectionKey } from "./sections";
export {
  isOpsModuleEnabled,
  areOpsMocksEnabled,
  opsMocksLatencyMs,
  opsMocksAgentCount,
} from "./feature-flag";
