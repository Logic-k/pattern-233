import type { DailyLog, DailySession, SessionPace, SessionStep, StepLog } from "../types"
import { localDateKey } from "./date"
import { patternQuotaFor } from "./pattern"
import { COMBINE_STEP_SIZE } from "./patternExercise"

/** How much content fits into a profile's dailyMinutes budget. */
export interface SessionBudget {
  pace: SessionPace
  minutes: number
  include: {
    shadowing: boolean
    srsReview: boolean
    newVocab: boolean
    grammar: boolean
    listening: boolean
    speaking: boolean
  }
  shadowingSentences: number
  srsLimit: number
  newVocabCount: number
  grammarExerciseLimit: number
  speakingTargetWords: number
  label: string
}

/**
 * Map daily study minutes → a concrete session shape.
 * Kept for profile-derived pacing (pattern quota reads from it as well).
 */
export function sessionBudgetFor(dailyMinutes: number): SessionBudget {
  const minutes = Math.max(5, dailyMinutes)

  return {
    pace: minutes <= 10 ? "micro" : minutes <= 20 ? "short" : minutes <= 40 ? "standard" : "long",
    minutes,
    include: {
      shadowing: minutes > 10,
      srsReview: true,
      newVocab: true,
      grammar: minutes > 10 && minutes <= 40,
      listening: minutes > 20,
      speaking: minutes > 20,
    },
    shadowingSentences: minutes <= 5 ? 2 : minutes <= 10 ? 3 : minutes <= 20 ? 3 : 5,
    srsLimit: minutes <= 5 ? 4 : minutes <= 10 ? 6 : minutes <= 20 ? 8 : minutes <= 40 ? 12 : 20,
    newVocabCount: 0,
    grammarExerciseLimit: minutes <= 20 ? 1 : minutes <= 40 ? 2 : 2,
    speakingTargetWords: minutes <= 40 ? 4 : 6,
    label:
      minutes <= 5
        ? "5분 미니 루틴"
        : minutes <= 10
          ? "10분 짧은 루틴"
          : minutes <= 20
            ? "15~20분 짧은 세션"
            : minutes <= 40
              ? "표준 세션"
              : "집중 세션",
  }
}

/** Inputs for the deterministic pattern session builder. */
export interface PatternSessionInput {
  /** Patterns to introduce (never-seen, ascending) — capped by daily quota. */
  newPatternNums: number[]
  /** Patterns due for spaced review (already introduced) — caller pre-limits. */
  duePatternNums: number[]
  /** Learned patterns (box ≥ 1) for the dialogue-combination step. */
  combinePatternNums?: number[]
}

/** Optional knobs for buildPatternSession. */
export interface PatternSessionOptions {
  /** Hard cap for the review step. Defaults to no extra cap (caller decides). */
  reviewLimit?: number
}

function stepId(kind: string, index: number): string {
  return `${kind}-${index}`
}

/**
 * Build a deterministic, offline pattern session: introduce new patterns,
 * then review what's due. No LLM, no I/O — pure assembly from SRS queues.
 * An empty-review fallback step guarantees the session is always renderable.
 */
export function buildPatternSession(
  date: string,
  budget: SessionBudget,
  input: PatternSessionInput,
  opts: PatternSessionOptions = {},
): DailySession {
  const newIds = input.newPatternNums
    .filter((n) => Number.isFinite(n) && n >= 1)
    .slice(0, patternQuotaFor(budget.minutes))
  const reviewIds =
    opts.reviewLimit === undefined
      ? input.duePatternNums
      : input.duePatternNums.slice(0, opts.reviewLimit)
  // The dialogue needs at least 3 turns to feel like an exchange; anything
  // fewer is silently skipped (the step only appears when it can be useful).
  const combineIds = (input.combinePatternNums ?? [])
    .filter((n) => Number.isFinite(n) && n >= 1)
    .slice(0, COMBINE_STEP_SIZE)

  const steps: SessionStep[] = []
  if (newIds.length > 0) {
    steps.push({ id: stepId("new-patterns", 0), kind: "new-patterns", patternIds: newIds })
  }
  if (reviewIds.length > 0) {
    steps.push({
      id: stepId("pattern-review", steps.length),
      kind: "pattern-review",
      patternIds: reviewIds,
    })
  }
  // Application practice comes after recall: review refreshes the patterns,
  // then the learner strings them into a conversation.
  if (combineIds.length >= COMBINE_STEP_SIZE) {
    steps.push({
      id: stepId("pattern-combine", steps.length),
      kind: "pattern-combine",
      patternIds: combineIds,
    })
  }
  if (steps.length === 0) {
    steps.push({ id: stepId("pattern-review", 0), kind: "pattern-review", patternIds: [] })
  }

  return {
    date,
    curriculumWeek: 0,
    steps,
    status: "ready",
    stepLogs: [],
    currentStepIndex: 0,
    degraded: false,
    estimatedMinutes: budget.minutes,
    pace: budget.pace,
  }
}

export function startSession(session: DailySession): DailySession {
  if (session.status === "done") return session
  return {
    ...session,
    status: "in-progress",
    startedAt: session.startedAt ?? new Date().toISOString(),
  }
}

export function advanceStep(session: DailySession, log: StepLog): DailySession {
  const nextIndex = session.currentStepIndex + 1
  const done = nextIndex >= session.steps.length
  const next: DailySession = {
    ...session,
    stepLogs: [...session.stepLogs.filter((l) => l.stepId !== log.stepId), log],
    currentStepIndex: done ? session.currentStepIndex : nextIndex,
    status: done ? "done" : "in-progress",
  }
  if (done) {
    next.completedAt = new Date().toISOString()
  }
  return next
}

const SPEAKING_KINDS = new Set(["shadowing", "speaking-mission"])
const LISTENING_KINDS = new Set(["listening"])

/**
 * Derive a DailyLog from completed step timers + confidence self-rating.
 * Pattern counters (introduced/reviewed) come from step-log meta.
 */
export function buildDailyLogFromSession(
  session: DailySession,
  confidenceRating: number,
  notes = "",
): DailyLog {
  const byId = new Map(session.steps.map((s) => [s.id, s]))
  let speakingSeconds = 0
  let listeningSeconds = 0
  let vocabReviewed = 0
  let vocabNew = 0
  let patternsIntroduced = 0
  let patternsReviewed = 0
  const pronunciationScores: number[] = []

  for (const log of session.stepLogs) {
    const step = byId.get(log.stepId)
    if (!step) continue
    if (SPEAKING_KINDS.has(step.kind)) speakingSeconds += log.seconds
    if (LISTENING_KINDS.has(step.kind)) listeningSeconds += log.seconds
    if (step.kind === "srs-review") {
      vocabReviewed += log.meta?.reviewed ?? 0
    }
    if (step.kind === "new-vocab") {
      vocabNew += log.meta?.learned ?? 0
    }
    if (step.kind === "new-patterns") {
      patternsIntroduced += log.meta?.patternsIntroduced ?? 0
    }
    if (step.kind === "pattern-review") {
      patternsReviewed += log.meta?.patternsReviewed ?? 0
    }
    // Only speaking-kind steps carry a real pronunciation score. Pattern step
    // scores are accuracy ratios and must not leak into "발음".
    if (SPEAKING_KINDS.has(step.kind) && typeof log.score === "number") {
      pronunciationScores.push(log.score)
    }
  }

  const pronunciationScore =
    pronunciationScores.length > 0
      ? Math.round(pronunciationScores.reduce((a, b) => a + b, 0) / pronunciationScores.length)
      : confidenceRating

  return {
    date: session.date,
    speakingMinutes: Math.max(0, Math.round(speakingSeconds / 60)),
    listeningMinutes: Math.max(0, Math.round(listeningSeconds / 60)),
    vocabReviewed,
    vocabNew,
    patternsIntroduced,
    patternsReviewed,
    pronunciationScore: Math.min(5, Math.max(1, pronunciationScore)),
    confidenceRating: Math.min(5, Math.max(1, confidenceRating)),
    notes,
  }
}

export function todaySessionKey(date: Date = new Date()): string {
  return localDateKey(date)
}
