import { contractInstant } from "./contract-timing.js";
import { findRecordedStoryOption, readStoryPresentation } from "./story-presentation.js";

const SUBMITTED_STATUSES = new Set(["submitted", "under_review", "pending_review"]);
const RECORDED_STATUSES = new Set(["Submitted", "Revision Required", "Approved", "Rejected", "Completed"]);
const REJECTIONS = new Map([
  ["INVALID_PLAYER_CONTRACT_SUBMIT_REQUEST", "Your response wasn’t accepted. Choose an answer and check that your explanation is 20–4,000 characters."],
  ["CONTRACT_NOT_AVAILABLE", "This Story is no longer available to submit. Refresh Contracts to see what’s open."],
  ["CONTRACT_NOT_ACCEPTED", "Accept this contract in Contracts before sending your response."],
  ["CONTRACT_PROGRESS_LOCKED", "This response can no longer be changed. Refresh Contracts to see what was saved."],
  ["CONTRACT_PROGRESS_NOT_SUBMITTABLE", "This contract isn’t open for responses. Refresh Contracts to check its status."],
]);

function sameResponse(recorded, response) {
  return recorded?.optionKey === response.optionKey && recorded.rationale === response.rationale;
}

export function storyContractChanged(error) {
  return Number(error?.status) === 409 && String(error?.code || "").toLowerCase() === "story_contract_changed";
}

export function storyPresentationChanged(error) {
  return Number(error?.status) === 409 && String(error?.code || "").toLowerCase() === "story_presentation_changed";
}

export function storyDecisionRejection(error) {
  const status = Number(error?.status || 0);
  if (status === 403) return "You don’t have permission to send a response to this Story.";
  if (status < 400 || status >= 500) return "";
  return REJECTIONS.get(String(error?.code || "").toUpperCase()) || "";
}

export function confirmsStoryDecision(result, contractId, response, storyContractRef) {
  const progress = result?.progress;
  const recorded = progress?.evidencePayload?.storyDecision;
  const presentation = readStoryPresentation(progress?.recordedStoryPresentation, contractId);
  return result?.ok === true && progress?.contractKey === contractId
    && (!storyContractRef || result.contract?.storyContractRef === storyContractRef)
    && SUBMITTED_STATUSES.has(progress.status) && Number.isFinite(contractInstant(progress.submittedAt))
    && sameResponse(recorded, response) && (!response.presentationVersion
      || (presentation?.presentationVersion === response.presentationVersion && Boolean(findRecordedStoryOption(presentation, recorded))));
}

export function hasRecordedStoryDecision(contract) {
  return contract?.interaction?.type === "story_decision" && RECORDED_STATUSES.has(contract.status) &&
    Boolean(contract.submission?.storyDecision) && Number.isFinite(contractInstant(contract.submission.recordedAt));
}

export function readRecordedStoryDecision(contracts, attempt) {
  const matches = contracts?.items?.filter(({ id }) => id === attempt.contractId);
  const contract = matches?.length === 1 ? matches[0] : null;
  if (!hasRecordedStoryDecision(contract) || (attempt.storyContractRef && contract.storyContractRef !== attempt.storyContractRef)) return "";
  const record = contract.submission;
  const recordedAt = contractInstant(record.recordedAt);

  const priorAt = contractInstant(attempt.previousRecordedAt);
  if (Number.isFinite(priorAt) ? recordedAt <= priorAt : attempt.revision) return "";
  if (!sameResponse(record.storyDecision, attempt.response)) return "different";
  const version = attempt.response.presentationVersion;
  if (!version) return "confirmed";
  if (!record.recordedStoryPresentation) return "";
  return record.recordedStoryPresentation.presentationVersion === version ? "confirmed" : "different";
}
