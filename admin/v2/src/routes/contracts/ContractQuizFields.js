import { AdminField } from "../../components/index.js";
import { createElement } from "../../components/dom.js";

const MAX_QUESTIONS = 20;
const MAX_CHOICES = 8;

// The editor owns one ungraded quiz with single-choice questions. Existing
// materials outside this shape stay with their original authoring flow.
export function editableContractQuiz(materials) {
  if (!Array.isArray(materials) || materials.length !== 1) return null;
  const [quiz] = materials;
  const questions = quiz?.questions;
  if (quiz?.type !== "quiz" || quiz.gradingMode !== "ungraded" ||
      Object.keys(quiz).length !== 3 || !Array.isArray(questions) ||
      !questions.length || questions.length > MAX_QUESTIONS ||
      !questions.every((question, index) =>
        question?.questionType === "multiple_choice" && Object.keys(question).length === 4 &&
        question.questionKey === `q${index + 1}` && typeof question.prompt === "string" &&
        Array.isArray(question.options) && question.options.length >= 2 &&
        question.options.length <= MAX_CHOICES && question.options.every((option, optionIndex) =>
          option?.optionKey === `a${optionIndex + 1}` && typeof option.label === "string" &&
          Object.keys(option).length === 2
        )
      )) return null;
  return questions;
}

export function ContractQuizFields(initialQuestions = []) {
  const rows = [];
  const list = createElement("div", { className: "admin-contract-form__items" });
  const add = createElement("button", {
    className: "admin-button admin-button--quiet", text: "Add quiz question", attrs: { type: "button" },
  });
  const element = createElement("fieldset", {
    className: "admin-contract-form__group",
    children: [
      createElement("legend", { text: "Quiz" }),
      createElement("p", { text: "Students choose one answer per question. You review their answers." }),
      list,
      add,
    ],
  });

  function addQuestion(question = {}, focus = false) {
    const prompt = AdminField({ name: "quizQuestion", label: "Question text", type: "textarea", rows: 2, value: question.prompt });
    const choices = AdminField({
      name: "quizChoices", label: "Answer choices", type: "textarea", rows: 4,
      hint: "Put each answer on its own line. Enter 2 to 8 choices.",
      value: question.options?.map((option) => option.label).join("\n") || "",
    });
    const remove = createElement("button", {
      className: "admin-button admin-button--quiet", text: "Remove question", attrs: { type: "button" },
    });
    const item = createElement("fieldset", {
      className: "admin-contract-form__group",
      children: [createElement("legend", { text: "Question" }), prompt.element, choices.element, remove],
    });
    const row = { prompt, choices };
    rows.push(row);
    list.append(item);
    add.disabled = rows.length >= MAX_QUESTIONS;
    remove.addEventListener("click", () => {
      rows.splice(rows.indexOf(row), 1);
      item.remove();
      add.disabled = false;
      add.focus();
    });
    if (focus) prompt.focus();
  }

  for (const question of initialQuestions) addQuestion(question);
  add.addEventListener("click", () => addQuestion({}, true));

  function read(addError) {
    return rows.map(({ prompt, choices }, index) => {
      prompt.setError("");
      choices.setError("");
      const text = prompt.getValue().trim();
      const labels = choices.getValue().split("\n").map((entry) => entry.trim()).filter(Boolean);
      if (!text) addError(prompt, "Question text", "Enter the question.");
      if (text.length > 500) addError(prompt, "Question text", "Use 500 characters or fewer.");
      if (labels.length < 2 || labels.length > MAX_CHOICES || labels.some((label) => label.length > 240)) {
        addError(choices, "Answer choices", "Enter 2 to 8 choices, each 240 characters or fewer.");
      } else if (new Set(labels.map((label) => label.toLowerCase())).size !== labels.length) {
        addError(choices, "Answer choices", "Give each choice different wording.");
      }
      return {
        questionKey: `q${index + 1}`, questionType: "multiple_choice", prompt: text,
        options: labels.map((label, optionIndex) => ({ optionKey: `a${optionIndex + 1}`, label })),
      };
    });
  }

  return { element, read };
}
