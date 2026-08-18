import type { Pattern } from "../data/patterns"
import { PATTERNS } from "../data/patterns"
import type { QuizQuestion, SessionStep } from "../types"
import type { ExerciseItem } from "./exercise"
import { shuffleWith } from "./exercise"
import { buildPatternBlankQuiz, collectDistractorPool, pickExample } from "./patternQuiz"

/**
 * Deterministic exercise assembly for the pattern curriculum steps
 * (`new-patterns` / `pattern-review`). Pure functions — the session player
 * renders the returned items; SRS state changes are driven by the player's
 * results (blank quiz = "forgot?" trigger, meaning quiz = review pass).
 */

/** Default pattern lookup built from the 233-pattern dataset. */
export const DEFAULT_PATTERN_BY_NUM: ReadonlyMap<number, Pattern> = new Map(
  PATTERNS.map((p) => [p.num, p]),
)

export interface PatternExerciseOptions {
  /** Pattern lookup keyed by pattern number (defaults to the full dataset). */
  patternByNum?: ReadonlyMap<number, Pattern>
  /** Cross-pattern distractor words; collected on demand when omitted. */
  distractorPool?: string[]
  /** Seeded rng for deterministic tests. */
  rng?: () => number
  /** Max examples rendered on the intro card (default: all). */
  introExampleLimit?: number
}

function lookup(byNum: ReadonlyMap<number, Pattern> | undefined): ReadonlyMap<number, Pattern> {
  return byNum ?? DEFAULT_PATTERN_BY_NUM
}

/** Intro card item: the full pattern (title, meaning, 10 examples + TTS). */
export function buildPatternIntro(
  pattern: Pattern,
  options: Pick<PatternExerciseOptions, "introExampleLimit"> = {},
): ExerciseItem {
  if (options.introExampleLimit !== undefined && options.introExampleLimit > 0) {
    return {
      type: "pattern-intro",
      pattern: { ...pattern, examples: pattern.examples.slice(0, options.introExampleLimit) },
    }
  }
  return { type: "pattern-intro", pattern }
}

/**
 * Word-bank assembly for a random example sentence of the pattern. The player
 * rebuilds the shuffled chips from `sentence` (mirrors the legacy word-bank).
 */
export function buildPatternWordBankItem(
  pattern: Pattern,
  _distractorPool: string[],
  rng: () => number = Math.random,
): ExerciseItem {
  const example = pickExample(pattern, rng)
  return {
    type: "pattern-word-bank",
    patternNum: pattern.num,
    sentence: example.en,
    translation: example.ko,
  }
}

/** Fill-blank multiple-choice quiz for a pattern — the SRS "forgot?" trigger. */
export function buildPatternBlankItem(
  pattern: Pattern,
  distractorPool: string[],
  options: { id?: string; title?: string } = {},
  rng: () => number = Math.random,
): ExerciseItem {
  const question = buildPatternBlankQuiz(pattern, distractorPool, options, rng)
  return { type: "pattern-blank", patternNum: pattern.num, question }
}

/**
 * Meaning-matching review quiz: shows a random example sentence, learner picks
 * the correct pattern meaning among cross-pattern distractors.
 */
export function buildPatternMeaningQuiz(
  pattern: Pattern,
  pool: Pattern[],
  rng: () => number = Math.random,
): QuizQuestion {
  const example = pickExample(pattern, rng)
  const distractors = shuffleWith(
    pool
      .filter((p) => p.num !== pattern.num && p.meaning !== pattern.meaning)
      .map((p) => p.meaning),
    rng,
  ).slice(0, 3)
  return {
    id: `pattern-meaning-${pattern.num}`,
    type: "multiple-choice",
    prompt: `"${example.en}"의 뜻은?`,
    options: shuffleWith([pattern.meaning, ...distractors], rng),
    answer: pattern.meaning,
    explanation: example.ko,
  }
}

function patternsFrom(byNum: ReadonlyMap<number, Pattern>): Pattern[] {
  return [...byNum.values()]
}

/**
 * Production card: the learner writes their own sentence using the pattern,
 * then compares it against a random model example. `model` (the example
 * sentence in English) is shown after submission for self-comparison.
 */
export function buildPatternCreateItem(
  pattern: Pattern,
  rng: () => number = Math.random,
): ExerciseItem {
  const example = pickExample(pattern, rng)
  return {
    type: "pattern-create",
    patternNum: pattern.num,
    pattern,
    model: example.en,
  }
}

/**
 * Speak-aloud card: shows a random example sentence with its Korean meaning
 * hidden behind a toggle, plays it via TTS, and asks the learner to say it
 * aloud before self-rating. Mirrors the MD method's "한국어 뜻을 가린 뒤 영어
 * 문장을 말하고" step.
 */
export function buildPatternSpeakItem(
  pattern: Pattern,
  rng: () => number = Math.random,
): ExerciseItem {
  const example = pickExample(pattern, rng)
  return {
    type: "pattern-speak",
    patternNum: pattern.num,
    pattern,
    sentence: example.en,
    translation: example.ko,
  }
}

/**
 * Assemble exercises for one pattern step.
 * - `new-patterns`: intro card → speak-aloud → word-bank → blank quiz → create
 *   (per pattern; the create card asks for two sentences).
 * - `pattern-review`: meaning-matching quiz (per pattern).
 * - `pattern-combine`: 3-turn mini-dialogue + recap (learned patterns).
 * Unknown pattern numbers are skipped; empty steps produce an empty queue.
 */
export function buildPatternExercises(
  step: SessionStep,
  options: PatternExerciseOptions = {},
): ExerciseItem[] {
  if (
    step.kind !== "new-patterns" &&
    step.kind !== "pattern-review" &&
    step.kind !== "pattern-combine"
  ) {
    return []
  }
  const byNum = lookup(options.patternByNum)
  const rng = options.rng ?? Math.random
  const distractorPool = options.distractorPool ?? collectDistractorPool(0, rng)

  const patterns = step.patternIds
    .map((num) => byNum.get(num))
    .filter((p): p is Pattern => p !== undefined)

  if (step.kind === "pattern-combine") {
    return buildPatternCombineItems(patterns, options)
  }

  if (step.kind === "pattern-review") {
    return patterns.map((p) => ({
      type: "pattern-meaning" as const,
      patternNum: p.num,
      question: buildPatternMeaningQuiz(p, patternsFrom(byNum), rng),
    }))
  }

  return patterns.flatMap((p): ExerciseItem[] => [
    buildPatternIntro(p, options),
    buildPatternSpeakItem(p, rng),
    buildPatternWordBankItem(p, distractorPool, rng),
    buildPatternBlankItem(p, distractorPool, { id: `pattern-blank-${p.num}` }, rng),
    buildPatternCreateItem(p, rng),
  ])
}

/** Re-exported for the word-bank player chips (same API as the legacy builder). */
export { buildPatternWordBank } from "./patternQuiz"

// --- Pattern dialogue combination (v6) ----------------------------------------

/** Max patterns combined into the mini-dialogue (3 turns: A → B → A). */
export const COMBINE_STEP_SIZE = 3

/** One utterance of the combined mini-dialogue. */
export interface DialogueTurn {
  speaker: "A" | "B"
  patternNum: number
  patternTitle: string
  sentence: string
  translation: string
}

/** High-frequency English words excluded from topical pairing. */
const DIALOGUE_STOPWORDS = new Set([
  "i",
  "you",
  "we",
  "they",
  "he",
  "she",
  "it",
  "the",
  "a",
  "an",
  "to",
  "of",
  "in",
  "on",
  "at",
  "for",
  "with",
  "and",
  "but",
  "or",
  "so",
  "that",
  "this",
  "these",
  "those",
  "my",
  "your",
  "our",
  "their",
  "his",
  "her",
  "its",
  "me",
  "us",
  "them",
  "him",
  "am",
  "is",
  "are",
  "was",
  "were",
  "be",
  "been",
  "being",
  "do",
  "does",
  "did",
  "have",
  "has",
  "had",
  "will",
  "would",
  "can",
  "could",
  "should",
  "shall",
  "may",
  "might",
  "must",
  "not",
  "no",
  "yes",
  "very",
  "really",
  "just",
  "about",
  "up",
  "down",
  "out",
  "off",
  "over",
  "under",
  "there",
  "here",
  "what",
  "when",
  "where",
  "who",
  "why",
  "how",
  "all",
  "any",
  "some",
  "one",
  "two",
  "from",
  "by",
  "as",
  "if",
  "then",
  "than",
  "too",
  "also",
  "only",
  "still",
  "even",
  "well",
  "okay",
  "yeah",
  "right",
  "sure",
  "good",
  "bad",
  "thing",
  "things",
  "time",
  "day",
  "way",
  "get",
  "got",
  "go",
  "going",
  "want",
  "like",
  "know",
  "think",
  "see",
  "come",
  "make",
  "take",
  "let",
  "say",
  "tell",
  "ask",
  "need",
  "feel",
  "look",
  "find",
  "give",
  "use",
  "try",
  "work",
  "live",
  "play",
  "love",
  "hate",
  "thanks",
  "thank",
  "please",
  "excuse",
  "sorry",
  "hello",
  "hi",
  "bye",
])

/** Content words of a sentence: lowercased, punctuation stripped, stopwords removed. */
function contentWords(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2 && !DIALOGUE_STOPWORDS.has(w)),
  )
}

/** Shared-content-word count between two sentences (0 when unrelated). */
function topicalScore(a: string, b: string): number {
  const wa = contentWords(a)
  const wb = contentWords(b)
  let score = 0
  for (const w of wa) if (wb.has(w)) score += 1
  return score
}

function permutationsOf<T>(items: T[]): T[][] {
  if (items.length <= 1) return [items]
  const out: T[][] = []
  for (let i = 0; i < items.length; i += 1) {
    const head = items[i]
    if (head === undefined) continue
    for (const rest of permutationsOf([...items.slice(0, i), ...items.slice(i + 1)])) {
      out.push([head, ...rest])
    }
  }
  return out
}

/**
 * Order turns so adjacent sentences share as many content words as possible —
 * the exchange then reads like a real conversation instead of random drills.
 * Exhaustive over 3! = 6 permutations.
 */
function bestDialogueOrder<T extends { sentence: string }>(items: T[]): T[] {
  if (items.length <= 1) return items
  let best = items
  let bestScore = -1
  for (const perm of permutationsOf(items)) {
    let score = 0
    for (let i = 0; i < perm.length - 1; i += 1) {
      score += topicalScore(perm[i]?.sentence ?? "", perm[i + 1]?.sentence ?? "")
    }
    if (score > bestScore) {
      bestScore = score
      best = perm
    }
  }
  return best
}

/**
 * Assemble the dialogue-combination step: a mini-conversation (A → B → A)
 * where each turn uses one learned pattern. The learner rebuilds each turn
 * from its word bank (distractor chips come from the other turns' sentences),
 * then reads the finished script aloud on the recap card. Requires ≥3
 * patterns; fewer returns an empty queue (the step auto-completes silently).
 */
export function buildPatternCombineItems(
  patterns: Pattern[],
  options: PatternExerciseOptions = {},
): ExerciseItem[] {
  if (patterns.length < COMBINE_STEP_SIZE) return []
  const rng = options.rng ?? Math.random
  const picked = patterns.slice(0, COMBINE_STEP_SIZE).map((p) => {
    const example = pickExample(p, rng)
    return { pattern: p, sentence: example.en, translation: example.ko }
  })
  const ordered = bestDialogueOrder(picked)
  const turns: DialogueTurn[] = ordered.map((turn, i) => ({
    speaker: i % 2 === 0 ? "A" : "B",
    patternNum: turn.pattern.num,
    patternTitle: turn.pattern.title,
    sentence: turn.sentence,
    translation: turn.translation,
  }))
  const sentences = turns.map((t) => t.sentence)
  const turnItems: ExerciseItem[] = turns.map((turn) => ({
    type: "pattern-dialogue-turn",
    patternNum: turn.patternNum,
    patternTitle: turn.patternTitle,
    speaker: turn.speaker,
    sentence: turn.sentence,
    translation: turn.translation,
    distractors: sentences.filter((s) => s !== turn.sentence),
  }))
  return [...turnItems, { type: "pattern-dialogue-recap", turns }]
}
