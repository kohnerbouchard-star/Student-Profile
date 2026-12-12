export const MAX_CONTRACT_QUESTIONS = 10;
export const MIN_CONTRACT_OPTIONS = 2;
export const MAX_CONTRACT_OPTIONS = 6;
export const MAX_CONTRACT_PROMPT_LENGTH = 320;
export const MAX_CONTRACT_OPTION_LENGTH = 160;

const KEY = /^[a-z][a-z0-9_-]{0,31}$/u;
const PRIVATE_REFERENCE = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/iu;

export function hasPrivateContractReference(value) {
  return PRIVATE_REFERENCE.test(value);
}

function canonicalText(value, limit) {
  return typeof value === "string" && value.length > 0 && value === value.trim() && Array.from(value).length <= limit &&
    !hasPrivateContractReference(value);
}

function takeKey(value, seen) {
  if (typeof value !== "string" || !KEY.test(value) || seen.has(value)) return false;
  seen.add(value);
  return true;
}

export function readContractChoiceQuestions(value) {
  if (!Array.isArray(value) || value.length > MAX_CONTRACT_QUESTIONS) return null;
  const questionKeys = new Set();
  const questions = [];
  for (const question of value) {
    if (!takeKey(question?.questionKey, questionKeys) || !canonicalText(question.prompt, MAX_CONTRACT_PROMPT_LENGTH) ||
      !Array.isArray(question.options) || question.options.length < MIN_CONTRACT_OPTIONS || question.options.length > MAX_CONTRACT_OPTIONS) return null;
    const optionKeys = new Set();
    const options = [];
    for (const option of question.options) {
      if (!takeKey(option?.optionKey, optionKeys) || !canonicalText(option.label, MAX_CONTRACT_OPTION_LENGTH)) return null;
      options.push(Object.freeze({ optionKey: option.optionKey, label: option.label }));
    }
    questions.push(Object.freeze({ questionKey: question.questionKey, prompt: question.prompt, options: Object.freeze(options) }));
  }
  return Object.freeze(questions);
}

export function matchesContractChoiceQuestions(expected, value) {
  const terms = readContractChoiceQuestions(expected);
  const questions = readContractChoiceQuestions(value);
  return terms !== null && questions !== null && JSON.stringify(terms) === JSON.stringify(questions);
}

export function readRecordedContractAnswers(value, questions) {
  if (!Array.isArray(value) || value.length !== questions.length) return null;
  const answers = new Map();
  for (const answer of value) {
    if (!answer || answers.has(answer.questionKey) || !canonicalText(answer.prompt, MAX_CONTRACT_PROMPT_LENGTH) ||
      !canonicalText(answer.answer, MAX_CONTRACT_OPTION_LENGTH)) return null;
    answers.set(answer.questionKey, answer);
  }
  const ordered = [];
  for (const { questionKey, options } of questions) {
    const answer = answers.get(questionKey);
    if (!answer || !options.some(({ optionKey }) => optionKey === answer.optionKey)) return null;
    ordered.push({ prompt: answer.prompt, answer: answer.answer });
  }
  return ordered;
}
