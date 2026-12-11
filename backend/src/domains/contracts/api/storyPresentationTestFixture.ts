import type { PublicStoryPresentation } from "../../storylines/index.ts";

export const REVIEWED_STORY_CONTRACT = "contract.meridian.compare-financing-governance.v1";

export function storyPresentation(
  character = "a",
  label = "Shared financing and governance",
): PublicStoryPresentation {
  return {
    presentationVersion: `stp_${character.repeat(64)}`,
    decisionKey: "meridian_model_recommendation",
    sceneTitle: "A question of priorities",
    speakerRole: "Sponsor",
    question: "Which model would you choose?",
    options: [storyOption("multilateral", label), storyOption("finance_first", "Financing first")],
  };
}

function storyOption(optionKey: string, label: string) {
  return {
    optionKey,
    label,
    detail: "Review the trade-offs before choosing.",
    characterReaction: "That tells me what you value.",
    rationalePrompt: "Why did you choose this approach?",
  };
}
