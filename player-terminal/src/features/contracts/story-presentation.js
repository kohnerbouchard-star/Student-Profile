const STORY_CONTRACTS = new Set([
  "contract.meridian.compare-financing-governance.v1",
  "contract.meridian.belonging-long-term-status-decision.v1",
]);
export const STORY_OPTION_KEY = /^[a-z0-9_]{2,80}$/;
const PRESENTATION_VERSION = /^stp_[0-9a-f]{64}$/;
const STORY_CONTRACT_REF = /^scl_[0-9a-f]{64}$/u;
const INTERNAL_ID = /[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}/iu;

export function isStoryDecisionContract(contractKey) {
  return STORY_CONTRACTS.has(contractKey);
}

export function readStoryContractRef(value) {
  return typeof value === "string" && STORY_CONTRACT_REF.test(value) ? value : null;
}

function publicText(value) {
  return typeof value === "string" && value.length > 0 && value.length <= 4000 && value === value.trim()
    && !INTERNAL_ID.test(value);
}

function storyKey(value) {
  return typeof value === "string" && value === value.trim() && STORY_OPTION_KEY.test(value);
}

export function readStoryPresentation(value, contractKey) {
  return isStoryDecisionContract(contractKey) ? readStoredStoryPresentation(value) : null;
}

export function readStoredStoryPresentation(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { presentationVersion, decisionKey, sceneTitle, speakerRole, question, options } = value;
  if (typeof presentationVersion !== "string" || presentationVersion.length !== 68 || !PRESENTATION_VERSION.test(presentationVersion)
    || !storyKey(decisionKey)
    || !publicText(sceneTitle) || !publicText(speakerRole) || !publicText(question)
    || !Array.isArray(options) || options.length < 2 || options.length > 8) return null;

  const optionKeys = new Set();
  const publicOptions = [];
  for (const option of options) {
    if (!option || typeof option !== "object" || Array.isArray(option)) return null;
    const { optionKey, label, detail, characterReaction, rationalePrompt } = option;
    if (!storyKey(optionKey) || optionKeys.has(optionKey)
      || !publicText(label) || !publicText(detail)
      || !publicText(characterReaction) || !publicText(rationalePrompt)) return null;
    optionKeys.add(optionKey);
    publicOptions.push({ optionKey, label, detail, characterReaction, rationalePrompt });
  }
  return { presentationVersion, decisionKey, sceneTitle, speakerRole, question, options: publicOptions };
}

export function findRecordedStoryOption(presentation, decision) {
  return presentation?.options.find(({ optionKey }) => optionKey === decision?.optionKey);
}
