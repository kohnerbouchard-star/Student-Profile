export interface PublicStoryOption {
  readonly optionKey: string;
  readonly label: string;
  readonly detail: string;
  readonly characterReaction: string;
  readonly rationalePrompt: string;
}

export interface PublicStoryPresentation {
  readonly presentationVersion: string;
  readonly decisionKey: string;
  readonly sceneTitle: string;
  readonly speakerRole: string;
  readonly question: string;
  readonly options: readonly PublicStoryOption[];
}

export interface CurrentStoryPresentation {
  readonly contractKey: string;
  readonly presentation: PublicStoryPresentation;
}

export interface RecordedStoryPresentation {
  readonly progressId: string;
  readonly contractId: string;
  readonly optionKey: string;
  readonly presentation: PublicStoryPresentation;
}

export interface RecordedStoryPresentationScope {
  readonly gameSessionId: string;
  readonly contractIds: readonly string[];
  readonly progressIds: readonly string[];
  readonly playerId?: string;
}

export const STORY_DECISION_CONTRACT_KEYS = Object.freeze([
  "contract.meridian.compare-financing-governance.v1",
  "contract.meridian.belonging-long-term-status-decision.v1",
]);
const STORY_CONTRACT_KEYS = new Set<string>(STORY_DECISION_CONTRACT_KEYS);
const VERSION = /^stp_[0-9a-f]{64}$/u;
const STORY_KEY = /^[a-z0-9_]{2,80}$/u;
const INTERNAL_ID =
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/iu;

export function isStoryDecisionContract(contractKey: string): boolean {
  return STORY_CONTRACT_KEYS.has(contractKey);
}

export function isStoryPresentationVersion(value: unknown): value is string {
  return typeof value === "string" && value.length === 68 &&
    VERSION.test(value);
}

export function readPublicStoryPresentation(
  value: unknown,
): PublicStoryPresentation | null {
  const row = record(value);
  if (!row || !isStoryPresentationVersion(row.presentationVersion)) return null;
  const decisionKey = storyKey(row.decisionKey);
  const sceneTitle = publicText(row.sceneTitle);
  const speakerRole = publicText(row.speakerRole);
  const question = publicText(row.question);
  const source = row.options;
  if (
    !decisionKey || !sceneTitle || !speakerRole || !question ||
    !Array.isArray(source) || source.length < 2 || source.length > 8
  ) return null;

  const options: PublicStoryOption[] = [];
  const seen = new Set<string>();
  for (const item of source) {
    const option = record(item);
    if (!option) return null;
    const optionKey = storyKey(option.optionKey);
    const label = publicText(option.label);
    const detail = publicText(option.detail);
    const characterReaction = publicText(option.characterReaction);
    const rationalePrompt = publicText(option.rationalePrompt);
    if (
      !optionKey || seen.has(optionKey) || !label || !detail ||
      !characterReaction || !rationalePrompt
    ) return null;
    seen.add(optionKey);
    options.push({
      optionKey,
      label,
      detail,
      characterReaction,
      rationalePrompt,
    });
  }
  return {
    presentationVersion: row.presentationVersion,
    decisionKey,
    sceneTitle,
    speakerRole,
    question,
    options,
  };
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function storyKey(value: unknown): string {
  return typeof value === "string" && value === value.trim() &&
      STORY_KEY.test(value)
    ? value
    : "";
}

function publicText(value: unknown): string {
  const text = typeof value === "string" ? value.trim() : "";
  return text.length <= 4_000 && !INTERNAL_ID.test(text) ? text : "";
}
