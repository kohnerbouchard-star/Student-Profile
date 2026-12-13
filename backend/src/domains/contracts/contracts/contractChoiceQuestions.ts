import type { JsonObject } from "../../../supabase/tableTypes.ts";

const CHOICE_KEY = /^[a-z][a-z0-9_-]{0,31}$/u;
const PRIVATE_ID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/iu;

interface ContractChoiceOption {
  readonly optionKey: string;
  readonly label: string;
}

export interface ContractChoiceQuestion {
  readonly questionKey: string;
  readonly prompt: string;
  readonly options: readonly ContractChoiceOption[];
}

export interface RecordedContractChoiceAnswer {
  readonly questionKey: string;
  readonly optionKey: string;
  readonly prompt: string;
  readonly answer: string;
}

export function readRecordedContractChoiceAnswers(value: unknown): readonly RecordedContractChoiceAnswer[] | null {
  if (!Array.isArray(value) || !value.length || value.length > 10) return null;
  const answers: RecordedContractChoiceAnswer[] = [];
  const keys = new Set<string>();
  for (const entry of value) {
    const row = asRecord(entry);
    const { questionKey, optionKey, prompt, answer } = row;
    if (Object.keys(row).length !== 4 || !validKey(questionKey) || !validKey(optionKey) || keys.has(questionKey) ||
      typeof prompt !== "string" || prompt !== label(prompt, 320) || !prompt ||
      typeof answer !== "string" || answer !== label(answer, 160) || !answer) return null;
    keys.add(questionKey);
    answers.push({ questionKey, optionKey, prompt, answer });
  }
  return answers;
}

export function readContractChoiceQuestions(value: unknown): readonly ContractChoiceQuestion[] | null {
  if (!Array.isArray(value) || value.length > 10) return null;
  const questions: ContractChoiceQuestion[] = [];
  const keys = new Set<string>();
  for (const entry of value) {
    const row = asRecord(entry);
    const prompt = label(row.prompt, 320);
    const questionKey = row.questionKey;
    const options = readOptions(row.options);
    if (Object.keys(row).length !== 3 || !validKey(questionKey) || keys.has(questionKey) || !prompt || !options) return null;
    keys.add(questionKey);
    questions.push({ questionKey, prompt, options });
  }
  return questions;
}

export function staffContractChoiceQuestions(metadata: Record<string, unknown>): readonly ContractChoiceQuestion[] | null {
  if (Object.hasOwn(metadata, "choiceQuestions")) return readContractChoiceQuestions(metadata.choiceQuestions);
  // Old generic materials never qualified the typed response workflow.
  if (Array.isArray(metadata.materials) && metadata.materials.some((material) =>
    typeof asRecord(material).type === "string" && String(asRecord(material).type).trim().toLowerCase() === "quiz")) return null;
  return [];
}

export function activeContractChoiceQuestions(contract: {
  readonly sourceType: string;
  readonly completionMode: string;
  readonly metadata: Record<string, unknown>;
}): readonly ContractChoiceQuestion[] | null {
  if (contract.sourceType !== "teacher" || contract.completionMode !== "manual_review") return null;
  const questions = readContractChoiceQuestions(contract.metadata.choiceQuestions);
  return questions?.length ? questions : null;
}

export function captureContractChoiceAnswers(
  questions: readonly ContractChoiceQuestion[], evidence: Record<string, unknown>,
): JsonObject | null {
  if (!Array.isArray(evidence.answers) || evidence.answers.length !== questions.length ||
    Object.keys(evidence).some((key) => key !== "answers" && key !== "note") ||
    (Object.hasOwn(evidence, "note") && typeof evidence.note !== "string")) return null;

  const selected = new Map<string, string>();
  for (const value of evidence.answers) {
    const { questionKey, optionKey, ...other } = asRecord(value);
    if (Object.keys(other).length || !validKey(questionKey) || !validKey(optionKey) || selected.has(questionKey)) return null;
    selected.set(questionKey, optionKey);
  }
  const answers = [];
  for (const question of questions) {
    const option = question.options.find(({ optionKey }) => selected.get(question.questionKey) === optionKey);
    if (!option) return null;
    answers.push({ questionKey: question.questionKey, optionKey: option.optionKey, prompt: question.prompt, answer: option.label });
  }
  return { answers, ...(typeof evidence.note === "string" ? { note: evidence.note } : {}) };
}

export function matchesRecordedChoiceAnswers(recorded: JsonObject, current: JsonObject): boolean {
  const saved = recorded.answers;
  return recorded.note === current.note && Array.isArray(saved) && Array.isArray(current.answers) &&
    saved.length === current.answers.length && current.answers.every((value, index) => {
      const existing = asRecord(saved[index]);
      return Object.entries(asRecord(value)).every(([key, expected]) => existing[key] === expected);
    });
}

function readOptions(value: unknown): ContractChoiceOption[] | null {
  if (!Array.isArray(value) || value.length < 2 || value.length > 6) return null;
  const options: ContractChoiceOption[] = [];
  const keys = new Set<string>();
  for (const entry of value) {
    const row = asRecord(entry);
    const name = label(row.label, 160);
    if (Object.keys(row).length !== 2 || !validKey(row.optionKey) || keys.has(row.optionKey) || !name) return null;
    keys.add(row.optionKey);
    options.push({ optionKey: row.optionKey, label: name });
  }
  return options;
}

function validKey(value: unknown): value is string {
  return typeof value === "string" && CHOICE_KEY.test(value);
}

function label(value: unknown, maximum: number): string {
  const text = typeof value === "string" ? value.trim() : "";
  return text && Array.from(text).length <= maximum && !PRIVATE_ID.test(text) && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(text) ? text : "";
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
