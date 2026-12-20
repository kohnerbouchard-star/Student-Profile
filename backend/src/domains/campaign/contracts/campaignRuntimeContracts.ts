export const CAMPAIGN_PHASES = [
  "arrival",
  "opportunity",
  "rivalry",
  "shortage",
  "meridian_disruption",
  "open_conflict",
  "adaptation",
  "reconstruction",
  "continued_conflict",
] as const;

export type CampaignPhase = typeof CAMPAIGN_PHASES[number];

export const CAMPAIGN_STATUSES = [
  "active",
  "paused",
  "emergency_disabled",
  "completed",
] as const;

export type CampaignStatus = typeof CAMPAIGN_STATUSES[number];

export interface CampaignDefinitionRef {
  readonly packId: string;
  readonly packVersion: string;
  readonly definitionId: string;
  readonly definitionDigest: string;
}

export interface CampaignInstance {
  readonly campaignInstanceId: string;
  readonly gameId: string;
  readonly definition: CampaignDefinitionRef;
  readonly status: CampaignStatus;
  readonly currentPhase: CampaignPhase;
  readonly revision: number;
  readonly eventSequence: number;
  readonly executedEventKeys: readonly string[];
  readonly completedEffectKeys: readonly string[];
  readonly outcome: "reconstruction" | "continued_conflict" | null;
  readonly scheduledAt: string | null;
  readonly pausedAt: string | null;
  readonly disabledAt: string | null;
  readonly completedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export type CampaignEffectAudience = "all_players" | "affected_locations";

export type CampaignEffectDefinition =
  | {
      readonly kind: "publish_news";
      readonly newsDefinitionId: string;
      readonly audience: CampaignEffectAudience;
    }
  | {
      readonly kind: "publish_cutscene";
      readonly cutsceneDefinitionId: string;
      readonly audience: CampaignEffectAudience;
    }
  | {
      readonly kind: "create_contract";
      readonly contractDefinitionId: string;
      readonly targetLocationIds: readonly string[];
    }
  | {
      readonly kind: "notify_players";
      readonly notificationDefinitionId: string;
      readonly audience: CampaignEffectAudience;
    }
  | {
      readonly kind: "apply_market_shock";
      readonly marketShockDefinitionId: string;
      readonly magnitudeBasisPoints: number;
    }
  | {
      readonly kind: "set_store_scarcity";
      readonly scarcityDefinitionId: string;
      readonly targetLocationIds: readonly string[];
    }
  | {
      readonly kind: "set_route_state";
      readonly routeDefinitionIds: readonly string[];
      readonly state: "open" | "restricted" | "closed";
      readonly reason: "shortage" | "meridian_disruption" | "war" | "recovery";
    }
  | {
      readonly kind: "apply_player_impact";
      readonly playerImpactDefinitionId: string;
      readonly audience: CampaignEffectAudience;
      readonly magnitudeBasisPoints: number;
    };

export interface CampaignEventDefinition {
  readonly eventKey: string;
  readonly phase: CampaignPhase;
  readonly nextPhase: CampaignPhase | null;
  readonly completeCampaign: boolean;
  readonly prerequisites: readonly string[];
  readonly effects: readonly CampaignEffectDefinition[];
}

export interface CampaignExecutionCommand {
  readonly idempotencyKey: string;
  readonly campaignInstanceId: string;
  readonly gameId: string;
  readonly eventKey: string;
  readonly sequence: number;
  readonly effect: CampaignEffectDefinition;
}

export interface CampaignExecutionResult {
  readonly instance: CampaignInstance;
  readonly commands: readonly CampaignExecutionCommand[];
  readonly executionKey: string;
  readonly replayed: boolean;
}

export class CampaignRuntimeError extends Error {
  constructor(
    readonly code:
      | "campaign_game_scope_mismatch"
      | "campaign_game_not_active"
      | "campaign_not_active"
      | "campaign_revision_conflict"
      | "campaign_phase_conflict"
      | "campaign_transition_invalid"
      | "campaign_prerequisite_missing"
      | "campaign_effect_unsupported"
      | "campaign_effect_audience_unsupported"
      | "campaign_event_invalid",
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = "CampaignRuntimeError";
  }
}

export const SUPPORTED_CAMPAIGN_EFFECT_KINDS = [
  "publish_news",
  "notify_players",
  "apply_market_shock",
  "set_store_scarcity",
  "set_route_state",
] as const;

export const UNSUPPORTED_CAMPAIGN_EFFECTS = {
  publish_cutscene: {
    deliveryCode: "campaign_cutscene_adapter_unavailable",
    reason: "Campaign cutscene publication is unavailable. Remove the cutscene effect before activating or triggering the Campaign.",
  },
  create_contract: {
    deliveryCode: "campaign_contract_adapter_unavailable",
    reason: "Campaign Contract creation is unavailable. Remove the Contract effect before activating or triggering the Campaign.",
  },
  apply_player_impact: {
    deliveryCode: "campaign_player_impact_adapter_unavailable",
    reason: "Campaign Player impacts are unavailable. Remove the Player impact effect before activating or triggering the Campaign.",
  },
} as const;

export function unsupportedCampaignEffect(kind: unknown) {
  return typeof kind === "string" && Object.hasOwn(UNSUPPORTED_CAMPAIGN_EFFECTS, kind)
    ? UNSUPPORTED_CAMPAIGN_EFFECTS[kind as keyof typeof UNSUPPORTED_CAMPAIGN_EFFECTS]
    : null;
}

export const UNSUPPORTED_CAMPAIGN_AUDIENCE = {
  code: "campaign_effect_audience_unsupported",
  reason: "Campaign news and notifications currently require the all_players audience.",
} as const;

export function unsupportedCampaignAudience(kind: unknown, audience: unknown) {
  return (kind === "publish_news" || kind === "notify_players") && audience !== "all_players"
    ? UNSUPPORTED_CAMPAIGN_AUDIENCE
    : null;
}

export function assertCampaignEffectAudience(kind: unknown, audience: unknown): void {
  const unsupported = unsupportedCampaignAudience(kind, audience);
  if (unsupported) {
    throw new CampaignRuntimeError(unsupported.code, unsupported.reason, false);
  }
}
