import { contractRewardTimeline, readContractRewardState } from "../features/contracts/contract-reward-state.js";
import { contractInstant, formatContractInstant, readContractTiming } from "../features/contracts/contract-timing.js";
import { list, object, text, number } from "./read-model-values.js";

function contractStatus(contract, progress, now) {
  const status = text(progress?.status).toLowerCase();
  if (["completed", "approved", "rewarded"].includes(status)) return "Completed";
  if (status === "submitted") return "Submitted";
  if (["active", "accepted", "in_progress"].includes(status)) return "Active";
  if (contractInstant(contract.expiresAt) <= now) return "Expired";
  return "Available";
}

function payloadList(value) {
  if (Array.isArray(value)) return value.map((item) => text(item)).filter(Boolean);
  const body = object(value);
  const structured = [body.items, body.requirements, body.submissionRequirements].find(Array.isArray);
  const requirements = list(structured).map((item) => text(item)).filter(Boolean);
  const manualText = text(body.manualText);
  if (manualText && !requirements.includes(manualText)) requirements.unshift(manualText);
  return requirements;
}

export function normalizeContracts(snapshot, { now = Date.now() } = {}) {
  const contracts = object(object(snapshot.me).contracts);
  const progressByContract = new Map(list(contracts.progress).map((progress) => [progress.contractId, progress]));
  const items = list(contracts.available).map((contract) => {
    const progress = progressByContract.get(contract.contractId);
    const status = contractStatus(contract, progress, now);
    const accepted = status !== "Available" && status !== "Expired";
    const reward = object(contract.rewardPayload);
    const rewardState = readContractRewardState(contract.rewardPayload, progress, formatContractInstant);
    const target = object(contract.targetingPayload);
    const metadata = object(contract.metadata);
    const countryCodes = list(target.countryCodes);
    const requirements = payloadList(contract.requirementsPayload);
    return {
      id: text(contract.contractId),
      status,
      rewardState,
      title: text(contract.title, "Untitled contract"),
      issuer: text(metadata.issuer || contract.sourceType, "Econovaria"),
      location: countryCodes.length ? countryCodes.join(", ") : "All Nations",
      ...readContractTiming(contract, progress),
      urgency: Number.isFinite(contractInstant(contract.deadlineAt)) ? "medium" : "low",
      rewardCash: number(reward.cashAmount ?? reward.amount ?? object(reward.cash).amount),
      rewardXp: number(reward.xp ?? reward.experience),
      progress: status === "Completed" || status === "Submitted" ? 100 : status === "Active" ? 25 : 0,
      objective: text(contract.description, text(contract.instructions)),
      requirements,
      submission: progress ? {
        time: formatContractInstant(progress.submittedAt),
        url: text(object(progress.evidencePayload).submissionUrl),
        note: text(object(progress.evidencePayload).note)
      } : null,
      timeline: [
        { label: "Available", time: formatContractInstant(contract.publishedAt, "Available now"), complete: true },
        { label: "Accepted", time: accepted ? "Recorded" : "Pending", complete: accepted },
        { label: "Submitted for review", time: formatContractInstant(progress?.submittedAt, ["Submitted", "Completed"].includes(status) ? "Time not recorded" : "Pending"), complete: ["Submitted", "Completed"].includes(status) },
        contractRewardTimeline(rewardState)
      ]
    };
  });
  return {
    tabs: ["Active", "Available", "Submitted", "Completed", ...(items.some(({ status }) => status === "Expired") ? ["Expired"] : [])],
    lifecycle: ["Available", "Active", "Submitted", "Completed"],
    items
  };
}
