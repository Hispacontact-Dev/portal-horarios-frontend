// Estado del módulo con `useReducer`. Sin librerías de estado global (AGENTS.md).
export { OpsDataProvider, useOpsData } from "./OpsDataProvider";
export { CAMPAIGN_PARAM, OpsCampaignProvider, useOpsCampaign } from "./OpsCampaignProvider";
export type { OpsCampaignContextValue } from "./OpsCampaignProvider";
export { weekKey, myScheduleKey } from "./keys";
export type { CacheEntry, OpsDataAction, OpsDataState } from "./opsDataReducer";
