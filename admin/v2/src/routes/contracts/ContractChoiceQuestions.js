import { AdminField } from "../../components/AdminField.js";
import { createElement } from "../../components/dom.js";
import {
  MAX_CONTRACT_OPTION_LENGTH,
  MAX_CONTRACT_OPTIONS,
  MAX_CONTRACT_PROMPT_LENGTH,
  MAX_CONTRACT_QUESTIONS,
  MIN_CONTRACT_OPTIONS,
  hasPrivateContractReference,
  matchesContractChoiceQuestions,
} from "../../core/contract-choice-questions.js";

const SAVED_MODES = {
  auto_check: "Automatic check",
  attendance_scan: "Attendance scan",
  purchase_check: "Purchase check",
  stock_trade_check: "Stock trade check",
  story_flag_check: "Story flag check",
};

export function savedCompletionSetting(mode) {
  return SAVED_MODES[mode] || "";
}

function button(label, onClick) {
  const element = createElement("button", {
    className: "admin-button admin-button--quiet",
    attrs: { type: "button" },
    text: label,
  });
  element.addEventListener("click", onClick);
  return element;
}

function choiceTextField(name, value) {
  const field = AdminField({
    name,
    value,
    type: "textarea",
    rows: 2,
    autocomplete: "off",
  });
  field.setValue(value);
  field.control.required = true;
  return field;
}

function labelField(field, label) {
  field.label.replaceChildren(document.createTextNode(label));
}

function focusField({ control }) {
  control.focus({ preventScroll: true });
  const body = control.closest(".admin-dialog__body");
  if (!body) return;
  const rect = control.getBoundingClientRect();
  const viewport = body.getBoundingClientRect();
  if (rect.top < viewport.top || rect.bottom > viewport.bottom) control.scrollIntoView({ block: "center" });
}

function keys(prefix, existing) {
  const used = new Set(existing);
  let sequence = 0;
  return () => {
    let key;
    do key = `${prefix}${++sequence}`; while (used.has(key));
    used.add(key);
    return key;
  };
}

export function ContractChoiceQuestions(initial = []) {
  const questions = [];
  const nextQuestionKey = keys("q", initial.map(({ questionKey }) => questionKey));
  const questionList = createElement("div", { className: "admin-contract-questions__list" });
  const addQuestion = button("Add question", () => focusField(appendQuestion(null).prompt));
  const element = createElement("fieldset", {
    className: "admin-contract-form__group admin-contract-questions",
    children: [
      createElement("legend", { text: "Multiple-choice questions" }),
      createElement("p", { text: "Players select one answer per question. Staff review their answers." }),
      questionList,
      addQuestion,
    ],
  });
  element.hidden = true;

  function refreshLabels() {
    questions.forEach((question, questionIndex) => {
      const position = questionIndex + 1;
      question.legend.textContent = `Question ${position}`;
      labelField(question.prompt, `Question ${position} text`);
      question.remove.textContent = `Remove question ${position}`;
      question.remove.disabled = questions.length === 1;
      question.add.disabled = question.options.length === MAX_CONTRACT_OPTIONS;
      question.options.forEach((option, optionIndex) => {
        labelField(option.field, `Option ${optionIndex + 1}`);
        option.remove.textContent = `Remove option ${optionIndex + 1}`;
        option.remove.disabled = question.options.length === MIN_CONTRACT_OPTIONS;
      });
    });
    addQuestion.disabled = questions.length === MAX_CONTRACT_QUESTIONS;
  }

  function appendQuestion(saved) {
    const questionKey = saved?.questionKey || nextQuestionKey();
    const nextOptionKey = keys("o", saved?.options.map(({ optionKey }) => optionKey) || []);
    const prompt = choiceTextField("contractQuestionPrompt", saved?.prompt || "");
    const legend = createElement("legend");
    const list = createElement("div", { className: "admin-contract-questions__list" });
    const options = [];
    const add = button("Add option", () => focusField(appendOption(null).field));
    const remove = button("Remove question", () => {
      const index = questions.indexOf(question);
      questions.splice(index, 1);
      fieldset.remove();
      refreshLabels();
      focusField((questions[index] || questions.at(-1)).prompt);
    });
    const fieldset = createElement("fieldset", {
      className: "admin-contract-questions__question",
      children: [legend, prompt.element, list, createElement("div", { className: "admin-contract-questions__actions", children: [add, remove] })],
    });
    const question = { questionKey, legend, prompt, options, add, remove };

    function appendOption(savedOption) {
      const optionKey = savedOption?.optionKey || nextOptionKey();
      const field = choiceTextField("contractQuestionOption", savedOption?.label || "");
      const remove = button("Remove option", () => {
        const index = options.indexOf(option);
        options.splice(index, 1);
        row.remove();
        refreshLabels();
        focusField((options[index] || options.at(-1)).field);
      });
      const row = createElement("div", { className: "admin-contract-questions__option", children: [field.element, remove] });
      const option = { optionKey, field, remove };
      options.push(option);
      list.append(row);
      refreshLabels();
      return option;
    }

    for (const option of saved?.options || Array(MIN_CONTRACT_OPTIONS).fill(null)) appendOption(option);
    questions.push(question);
    questionList.append(fieldset);
    refreshLabels();
    return question;
  }

  function clearErrors() {
    questions.forEach(({ prompt, options }) => {
      prompt.setError("");
      options.forEach(({ field }) => field.setError(""));
    });
  }

  function readField(field, label, maxLength, errors) {
    const value = field.getValue().trim();
    let message = "";
    if (!value || Array.from(value).length > maxLength) message = `Enter 1–${maxLength} characters.`;
    else if (hasPrivateContractReference(value)) message = "Remove the private reference from this text.";
    if (message) {
      field.setError(message);
      errors.push({ fieldId: field.control.id, label, message });
    }
    return value;
  }

  initial.forEach(appendQuestion);
  return {
    element,
    clearErrors,
    setVisible(visible) {
      if (visible && questions.length === 0) appendQuestion(null);
      element.hidden = !visible;
    },
    validate({ editable, multipleChoice, errors }) {
      if (!editable) return undefined;
      const patch = multipleChoice ? questions.map(({ questionKey, prompt, options }, index) => ({
        questionKey,
        prompt: readField(prompt, `Question ${index + 1}`, MAX_CONTRACT_PROMPT_LENGTH, errors),
        options: options.map(({ optionKey, field }, optionIndex) => ({
          optionKey,
          label: readField(field, `Question ${index + 1}, option ${optionIndex + 1}`, MAX_CONTRACT_OPTION_LENGTH, errors),
        })),
      })) : [];
      return matchesContractChoiceQuestions(initial, patch) ? undefined : patch;
    },
  };
}
