import type { Pattern } from "../data/patterns"
import type { GrammarPattern, QuizQuestion, SessionStep, VocabWord } from "../types"
import type { PatternExerciseOptions } from "./patternExercise"
import { buildPatternExercises } from "./patternExercise"

/**
 * Pure builders/graders for the game-style exercises in the session player:
 * word-bank sentence assembly, match-pairs, typed-answer checking with
 * character diff highlighting, and the XP/combo rules. No React, no I/O —
 * everything here is unit-testable.
 */

export function shuffleWith<T>(items: T[], rng: () => number = Math.random): T[] {
  const copy = [...items]
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1))
    const a = copy[i]
    const b = copy[j]
    if (a === undefined || b === undefined) continue
    copy[i] = b
    copy[j] = a
  }
  return copy
}

/** Lowercase, collapse whitespace, and strip punctuation for lenient checks. */
export function normalizeAnswer(text: string): string {
  return text
    .toLowerCase()
    .replace(/[.,!?;:'"“”‘’¿¡、。！？「」『』…·-]/g, "")
    .replace(/\s+/g, " ")
    .trim()
}

const CJK_PATTERN = /[぀-ヿ㐀-鿿豈-﫿]/

/** True when the text is mostly CJK (Japanese/Chinese) — no space-delimited words. */
export function isCjk(text: string): boolean {
  const letters = text.replace(/[\s\d\p{P}]/gu, "")
  if (letters.length === 0) return false
  const cjkCount = [...letters].filter((ch) => CJK_PATTERN.test(ch)).length
  return cjkCount / letters.length > 0.5
}

/**
 * Split a sentence into word-bank tokens: whitespace words for alphabetic
 * languages, individual characters for CJK. Punctuation-only tokens dropped.
 */
export function tokenizeForWordBank(text: string): string[] {
  if (isCjk(text)) {
    return [...text.replace(/\s+/g, "")].filter((ch) => normalizeAnswer(ch).length > 0)
  }
  return text
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => normalizeAnswer(t).length > 0)
}

export interface BankToken {
  id: string
  text: string
}

export interface WordBankExercise {
  /** Shuffled chips shown to the learner. */
  bank: BankToken[]
  /** Token texts in correct order (normalized comparison target). */
  answerTokens: string[]
}

/**
 * Build a word-bank exercise from a target sentence. A couple of distractor
 * words (from other sentences/vocab) are mixed in when provided.
 */
export function buildWordBank(
  text: string,
  distractors: string[] = [],
  rng: () => number = Math.random,
): WordBankExercise {
  const answerTokens = tokenizeForWordBank(text)
  // Deduped cross-sentence distractor tokens (normalized): keeping duplicates
  // would let the same chip appear twice in the pool.
  const seenExtra = new Set<string>()
  const extra = distractors
    .flatMap((d) => tokenizeForWordBank(d))
    .filter((t) => {
      const normalized = normalizeAnswer(t)
      if (answerTokens.some((a) => normalizeAnswer(a) === normalized)) return false
      if (seenExtra.has(normalized)) return false
      seenExtra.add(normalized)
      return true
    })
  const extraCount = Math.min(extra.length, Math.max(2, Math.round(answerTokens.length * 0.3)))
  const chosen = shuffleWith(extra, rng).slice(0, extraCount)
  const bank = shuffleWith(
    [...answerTokens, ...chosen].map((t, i) => ({ id: `tok-${i}-${t}`, text: t })),
    rng,
  )
  return { bank, answerTokens }
}

/** Check an assembled word-bank answer leniently (punctuation/case-insensitive). */
export function checkWordBank(exercise: WordBankExercise, chosen: string[]): boolean {
  const expected = exercise.answerTokens.map(normalizeAnswer).join(" ")
  const actual = chosen.map(normalizeAnswer).join(" ")
  return expected === actual
}

export interface MatchPair {
  id: string
  left: string
  right: string
}

/** Split vocab into match-pair rounds of up to `pairsPerRound` word↔meaning pairs. */
export function buildMatchRounds(
  words: VocabWord[],
  pairsPerRound = 5,
  rng: () => number = Math.random,
): MatchPair[][] {
  const pairs: MatchPair[] = words.map((w) => ({ id: w.id, left: w.word, right: w.meaning }))
  const rounds: MatchPair[][] = []
  for (let i = 0; i < pairs.length; i += pairsPerRound) {
    const round = pairs.slice(i, i + pairsPerRound)
    if (round.length >= 2) rounds.push(round)
    else if (rounds.length > 0) rounds[rounds.length - 1]?.push(...round)
    else if (round.length > 0) rounds.push(round)
  }
  return rounds.map((r) => shuffleWith(r, rng))
}

export interface DiffSegment {
  text: string
  match: boolean
}

/**
 * Character-level LCS diff of the expected sentence against the learner's
 * attempt (both normalized). Returns expected-side segments marked matched /
 * missed for highlighting. Sentences are short, so O(n·m) is fine.
 */
export function charDiff(expected: string, attempt: string): DiffSegment[] {
  const e = [...normalizeAnswer(expected)]
  const a = [...normalizeAnswer(attempt)]
  const dp: number[][] = Array.from({ length: e.length + 1 }, () =>
    new Array<number>(a.length + 1).fill(0),
  )
  for (let i = e.length - 1; i >= 0; i -= 1) {
    const row = dp[i]
    const below = dp[i + 1]
    if (!row || !below) continue
    for (let j = a.length - 1; j >= 0; j -= 1) {
      row[j] = e[i] === a[j] ? (below[j + 1] ?? 0) + 1 : Math.max(below[j] ?? 0, row[j + 1] ?? 0)
    }
  }
  const matched = new Array<boolean>(e.length).fill(false)
  let i = 0
  let j = 0
  while (i < e.length && j < a.length) {
    if (e[i] === a[j]) {
      matched[i] = true
      i += 1
      j += 1
    } else if ((dp[i + 1]?.[j] ?? 0) >= (dp[i]?.[j + 1] ?? 0)) {
      i += 1
    } else {
      j += 1
    }
  }
  const segments: DiffSegment[] = []
  for (let k = 0; k < e.length; k += 1) {
    const ch = e[k] ?? ""
    const match = matched[k] ?? false
    const last = segments[segments.length - 1]
    if (last && last.match === match) last.text += ch
    else segments.push({ text: ch, match })
  }
  return segments
}

/** Accuracy 0..1 of an attempt against the expected text (char-level). */
export function diffAccuracy(expected: string, attempt: string): number {
  const segs = charDiff(expected, attempt)
  const total = segs.reduce((n, s) => n + s.text.length, 0)
  if (total === 0) return 0
  const hit = segs.filter((s) => s.match).reduce((n, s) => n + s.text.length, 0)
  return hit / total
}

// --- XP / combo rules -------------------------------------------------------

export const XP_CORRECT = 10
export const XP_RETRY = 5
export const COMBO_BONUS = 2
export const COMBO_BONUS_CAP = 10

/** XP for one exercise: full for first-try, reduced after a miss; combo adds a capped bonus. */
export function xpFor(firstTry: boolean, comboBefore: number): number {
  const base = firstTry ? XP_CORRECT : XP_RETRY
  const bonus = firstTry ? Math.min(comboBefore * COMBO_BONUS, COMBO_BONUS_CAP) : 0
  return base + bonus
}

/** Combo counter after an answer: +1 on first-try correct, reset otherwise. */
export function comboAfter(firstTry: boolean, comboBefore: number): number {
  return firstTry ? comboBefore + 1 : 0
}

/**
 * Deterministic XP reconstruction from persisted step counters (combo bonuses
 * are session-local and not replayed). Used for lifetime XP totals.
 */
export function xpFromCounts(exercises: number, firstTry: number): number {
  const misses = Math.max(0, exercises - firstTry)
  return firstTry * XP_CORRECT + misses * XP_RETRY
}

// --- Session step → exercise queue ------------------------------------------

export type ExerciseItem =
  | { type: "word-bank"; sentence: string; translation: string }
  | { type: "speak"; text: string; translation: string }
  | { type: "match-pairs"; pairs: MatchPair[] }
  | { type: "vocab-intro"; word: VocabWord }
  | { type: "quiz"; question: QuizQuestion; context?: string }
  | { type: "grammar-intro"; pattern: GrammarPattern }
  | { type: "listen-type"; text: string }
  | { type: "listen-content"; contentId: string }
  | { type: "speaking-mission"; mission: string; targetWords: string[] }

  // --- Pattern curriculum items (v6) ---

  /** Pattern intro card: title + meaning + example list (+ TTS in the player). */
  | { type: "pattern-intro"; pattern: Pattern }
  /** Word-bank assembly for one pattern example sentence. */
  | {
      type: "pattern-word-bank"
      patternNum: number
      sentence: string
      translation: string
    }
  /** Fill-blank multiple-choice quiz — the SRS "forgot?" trigger. */
  | { type: "pattern-blank"; patternNum: number; question: QuizQuestion }
  /** Meaning-matching review quiz (pattern meaning ← example sentence). */
  | { type: "pattern-meaning"; patternNum: number; question: QuizQuestion }
  /** Speak-aloud card: example with hidden Korean, TTS playback, self-rating. */
  | {
      type: "pattern-speak"
      patternNum: number
      pattern: Pattern
      sentence: string
      translation: string
    }
  /** Production card: learner writes their own sentence with the pattern. */
  | { type: "pattern-create"; patternNum: number; pattern: Pattern; model: string }

  // --- Pattern dialogue combination (v6) ---

  /**
   * One turn of a mini-dialogue that combines learned patterns: word-bank
   * assembly with a speaker label and the pattern frame shown. `distractors`
   * are the *other* dialogue turns' sentences — the player mixes their words
   * into the chip pool.
   */
  | {
      type: "pattern-dialogue-turn"
      patternNum: number
      patternTitle: string
      speaker: "A" | "B"
      sentence: string
      translation: string
      distractors: string[]
    }
  /** Final recap card: the whole assembled dialogue for reading aloud. */
  | {
      type: "pattern-dialogue-recap"
      turns: {
        speaker: "A" | "B"
        patternNum: number
        patternTitle: string
        sentence: string
        translation: string
      }[]
    }

/** Multiple-choice "meaning of X" question built locally from vocab. */
export function buildMeaningQuiz(
  word: VocabWord,
  pool: VocabWord[],
  rng: () => number = Math.random,
): QuizQuestion {
  const distractors = shuffleWith(
    pool.filter((w) => w.id !== word.id && w.meaning !== word.meaning).map((w) => w.meaning),
    rng,
  ).slice(0, 3)
  return {
    id: `mc-${word.id}`,
    type: "multiple-choice",
    prompt: `"${word.word}"의 뜻은?`,
    options: shuffleWith([word.meaning, ...distractors], rng),
    answer: word.meaning,
    explanation: word.example,
  }
}

/**
 * Turn one session step into a queue of bite-sized game exercises.
 * `dueQueue`/`newQueue` are the SRS selections computed by the caller.
 * Pattern steps (`new-patterns`/`pattern-review`/`pattern-combine`) route to
 * the pattern curriculum builders; pattern data comes from `patternByNum`.
 */
export function buildExercisesForStep(
  step: SessionStep,
  options: {
    dueQueue: VocabWord[]
    newQueue: VocabWord[]
    vocabPool: VocabWord[]
    shadowingLimit?: number
    grammarExerciseLimit?: number
    rng?: () => number
    /** Pattern lookup for pattern steps (defaults to the 233 dataset). */
    patternByNum?: ReadonlyMap<number, Pattern>
    /** Cross-pattern distractor words for pattern exercises. */
    patternDistractorPool?: string[]
  },
): ExerciseItem[] {
  const rng = options.rng ?? Math.random

  if (
    step.kind === "new-patterns" ||
    step.kind === "pattern-review" ||
    step.kind === "pattern-combine"
  ) {
    const patternOptions: PatternExerciseOptions = { rng }
    if (options.patternByNum !== undefined) patternOptions.patternByNum = options.patternByNum
    if (options.patternDistractorPool !== undefined) {
      patternOptions.distractorPool = options.patternDistractorPool
    }
    return buildPatternExercises(step, patternOptions)
  }

  if (step.kind === "shadowing") {
    const sentences = options.shadowingLimit
      ? step.sentences.slice(0, options.shadowingLimit)
      : step.sentences
    // Alternate assembly and speaking so listening/production mix naturally.
    return sentences.map((s, i) =>
      i % 2 === 1
        ? { type: "word-bank", sentence: s.text, translation: s.translation }
        : { type: "speak", text: s.text, translation: s.translation },
    )
  }

  if (step.kind === "srs-review") {
    return buildMatchRounds(options.dueQueue, 5, rng).map((pairs) => ({
      type: "match-pairs",
      pairs,
    }))
  }

  if (step.kind === "new-vocab") {
    const words = options.newQueue.slice(0, step.count)
    return words.flatMap((w): ExerciseItem[] => [
      { type: "vocab-intro", word: w },
      { type: "quiz", question: buildMeaningQuiz(w, options.vocabPool, rng) },
    ])
  }

  if (step.kind === "grammar-quiz") {
    const limit = options.grammarExerciseLimit ?? step.pattern.exercises.length
    return [
      { type: "grammar-intro", pattern: step.pattern },
      ...step.pattern.exercises
        .slice(0, Math.max(1, limit))
        .map((q): ExerciseItem => ({ type: "quiz", question: q, context: step.pattern.title })),
    ]
  }

  if (step.kind === "listening") {
    if (step.source === "content" && step.contentId) {
      return [{ type: "listen-content", contentId: step.contentId }]
    }
    return step.text ? [{ type: "listen-type", text: step.text }] : []
  }

  return [{ type: "speaking-mission", mission: step.mission, targetWords: step.targetWords }]
}
