export const storyContractKey = "contract.meridian.compare-financing-governance.v1";

export const originalStoryPresentation = {
  presentationVersion: `stp_${"a".repeat(64)}`,
  decisionKey: "meridian_model_recommendation",
  sceneTitle: "An agreement on the river",
  speakerRole: "Meridian Sponsor",
  question: "Which approach should the original river agreement take?",
  options: [{
    optionKey: "finance_first",
    label: "Finance & investment",
    detail: "Give financing priority in the first year.",
    characterReaction: "Then the investors will set the pace.",
    rationalePrompt: "Why should financing come first?",
  }, {
    optionKey: "multilateral",
    label: "Multilateral governance",
    detail: "Give each participating region a seat on the council.",
    characterReaction: "The council will need time to agree.",
    rationalePrompt: "Why is a shared council worth the delay?",
  }],
};

export const changedStoryPresentation = {
  ...originalStoryPresentation,
  presentationVersion: `stp_${"b".repeat(64)}`,
  sceneTitle: "Renewing the river agreement",
  question: "Which approach should the renewed river agreement take?",
  options: originalStoryPresentation.options.map((option) => option.optionKey === "multilateral" ? {
    ...option,
    label: "Independent regional councils",
    detail: "Create a separate council in each region.",
    characterReaction: "The regions will be able to act separately.",
    rationalePrompt: "How should the separate councils work together?",
  } : option),
};
