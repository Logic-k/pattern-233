import type { Pattern, PatternExample } from "../data/patterns"
import { PATTERNS } from "../data/patterns"
import type { QuizQuestion } from "../types"
import { buildWordBank, shuffleWith, tokenizeForWordBank } from "./exercise"

/**
 * Quiz/word-bank builders for the 233-pattern curriculum. Pure functions:
 * frame extraction (common-prefix detection with title fallback), fill-blank
 * multiple-choice generation with cross-pattern distractors, and a word-bank
 * helper bound to a pattern example.
 */

/** Tokens eligible as blank answers: letters/digits/apostrophes, punctuation stripped. */
export function contentTokens(text: string): string[] {
  return tokenizeForWordBank(text)
    .map((t) => t.replace(/^[^\p{L}\p{N}']+|[^\p{L}\p{N}']+$/gu, ""))
    .filter((t) => t.length > 0)
}

/** Pick a random example from a pattern (deterministic under a seeded rng). */
export function pickExample(pattern: Pattern, rng: () => number = Math.random): PatternExample {
  const examples = pattern.examples
  const picked = examples[Math.floor(rng() * examples.length)]
  if (picked === undefined) {
    throw new Error(`Pattern ${pattern.num} has no examples`)
  }
  return picked
}

function cleanTitle(title: string): string {
  return title
    .replace(/…/g, "")
    .replace(/\.{2,}/g, "")
    .trim()
}

/**
 * Longest token-level common prefix across all 10 examples — the reusable
 * "frame" of the pattern (e.g. "Would you please" for pattern 233).
 * Falls back to the cleaned title when no meaningful prefix exists.
 */
export function extractFrame(pattern: Pattern): string {
  const tokenized = pattern.examples.map((e) => tokenizeForWordBank(e.en))
  const first = tokenized[0]
  if (!first || first.length === 0) return cleanTitle(pattern.title)
  const common: string[] = []
  for (let i = 0; i < first.length; i += 1) {
    const token = first[i]
    if (tokenized.every((tokens) => tokens[i] === token)) common.push(token ?? "")
    else break
  }
  if (common.length < 2) return cleanTitle(pattern.title)
  return common.join(" ")
}

/** Replace the *last* word-boundary occurrence of `token` in `text` with a blank. */
export function replaceLastToken(text: string, token: string): string {
  const wordChar = /[\p{L}\p{N}']/u
  let idx = text.lastIndexOf(token)
  while (idx !== -1) {
    const before = idx > 0 ? (text[idx - 1] ?? "") : ""
    const after = text[idx + token.length] ?? ""
    if (!wordChar.test(before) && !wordChar.test(after)) {
      return `${text.slice(0, idx)}____${text.slice(idx + token.length)}`
    }
    idx = text.lastIndexOf(token, idx - 1)
  }
  return text
}

/** Replace the last content token of an example with a blank. */
export function blankExample(example: PatternExample): { prompt: string; answer: string } {
  const tokens = contentTokens(example.en)
  if (tokens.length === 0) return { prompt: example.en, answer: "" }
  const answer = tokens[tokens.length - 1] ?? ""
  return { prompt: replaceLastToken(example.en, answer), answer }
}

/**
 * Cross-pattern distractor word pool: deduped content tokens from every other
 * pattern's examples, shuffled and capped.
 */
export function collectDistractorPool(
  excludeNum: number,
  rng: () => number = Math.random,
  limit = 40,
): string[] {
  const tokens = new Set<string>()
  for (const pattern of PATTERNS) {
    if (pattern.num === excludeNum) continue
    for (const example of pattern.examples) {
      for (const token of contentTokens(example.en)) tokens.add(token)
    }
  }
  return shuffleWith([...tokens], rng).slice(0, limit)
}

/**
 * Fill-blank multiple-choice quiz: a random example with its last content
 * token blanked, plus 4 options (answer + 3 cross-pattern distractors).
 */
export function buildPatternBlankQuiz(
  pattern: Pattern,
  distractorPool: string[],
  options: { id?: string; title?: string } = {},
  rng: () => number = Math.random,
): QuizQuestion {
  const example = pickExample(pattern, rng)
  const tokens = contentTokens(example.en)
  if (tokens.length === 0) {
    throw new Error(`Pattern ${pattern.num} example has no blankable tokens`)
  }
  const answer = tokens[tokens.length - 1] ?? ""
  const exampleTokens = new Set(tokens)
  const distractors = shuffleWith(
    distractorPool.filter((d) => d !== answer && !exampleTokens.has(d)),
    rng,
  ).slice(0, 3)
  const optionsList = shuffleWith([answer, ...distractors], rng)
  return {
    id: options.id ?? `pattern-blank-${pattern.num}-${options.title ?? ""}`,
    type: "multiple-choice",
    prompt: replaceLastToken(example.en, answer),
    options: optionsList,
    answer,
    explanation: example.ko,
  }
}

/** Word-bank exercise for a specific pattern example (distractors mixed in). */
export function buildPatternWordBank(
  example: PatternExample,
  distractorPool: string[],
  rng: () => number = Math.random,
) {
  return buildWordBank(example.en, distractorPool, rng)
}
