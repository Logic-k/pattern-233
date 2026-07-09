import type {
  CurriculumWeek,
  DailyLog,
  DailySession,
  GrammarPattern,
  LearnerProfile,
  QuizQuestion,
  SessionPace,
  SessionStep,
  StepLog,
  StructuredCurriculum,
  VocabWord,
} from "../types"
import { dailyNewVocabQuota } from "../types"
import { localDateKey } from "./date"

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
 * Micro (≤10) prioritizes SRS + a tiny bit of input; full pipeline only at ≥25.
 */
export function sessionBudgetFor(dailyMinutes: number): SessionBudget {
  const minutes = Math.max(5, dailyMinutes)

  if (minutes <= 10) {
    return {
      pace: "micro",
      minutes,
      include: {
        shadowing: true,
        srsReview: true,
        newVocab: true,
        grammar: false,
        listening: false,
        speaking: false,
      },
      shadowingSentences: minutes <= 5 ? 2 : 3,
      srsLimit: minutes <= 5 ? 4 : 6,
      newVocabCount: dailyNewVocabQuota(minutes),
      grammarExerciseLimit: 0,
      speakingTargetWords: 0,
      label: minutes <= 5 ? "5분 미니 루틴" : "10분 짧은 루틴",
    }
  }

  if (minutes <= 20) {
    return {
      pace: "short",
      minutes,
      include: {
        shadowing: true,
        srsReview: true,
        newVocab: true,
        grammar: true,
        listening: false,
        speaking: false,
      },
      shadowingSentences: 3,
      srsLimit: 8,
      newVocabCount: dailyNewVocabQuota(minutes),
      grammarExerciseLimit: 1,
      speakingTargetWords: 0,
      label: "15~20분 짧은 세션",
    }
  }

  if (minutes <= 40) {
    return {
      pace: "standard",
      minutes,
      include: {
        shadowing: true,
        srsReview: true,
        newVocab: true,
        grammar: true,
        listening: true,
        speaking: true,
      },
      shadowingSentences: 5,
      srsLimit: 12,
      newVocabCount: dailyNewVocabQuota(minutes),
      grammarExerciseLimit: 2,
      speakingTargetWords: 4,
      label: "표준 세션",
    }
  }

  return {
    pace: "long",
    minutes,
    include: {
      shadowing: true,
      srsReview: true,
      newVocab: true,
      grammar: true,
      listening: true,
      speaking: true,
    },
    shadowingSentences: 6,
    srsLimit: 20,
    newVocabCount: dailyNewVocabQuota(minutes),
    grammarExerciseLimit: 2,
    speakingTargetWords: 6,
    label: "집중 세션",
  }
}

/** 1-based curriculum week from profile start date (local calendar days). */
export function curriculumWeekNumber(createdAt: string, today: Date = new Date()): number {
  const start = new Date(createdAt)
  const startLocal = new Date(start.getFullYear(), start.getMonth(), start.getDate())
  const todayLocal = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const diffMs = todayLocal.getTime() - startLocal.getTime()
  const diffDays = Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)))
  return Math.floor(diffDays / 7) + 1
}

/** Look up the structured week plan, falling back to a generic placeholder. */
export function weekPlanFor(
  structured: StructuredCurriculum | undefined,
  week: number,
): CurriculumWeek {
  const found = structured?.weeks.find((w) => w.week === week)
  if (found) return found
  // Clamp to last known week if past the plan end.
  const last = structured?.weeks.slice().sort((a, b) => b.week - a.week)[0]
  if (last && week > last.week) return { ...last, week }
  return {
    week,
    theme: "일반 회화 연습",
    grammarFocus: [],
    vocabDomains: [],
    speakingGoal: "오늘 배운 표현으로 짧은 대화 완성하기",
  }
}

function stepId(kind: string, index: number): string {
  return `${kind}-${index}`
}

/**
 * Offline / no-key fallback: only local SRS steps so the app never blocks on
 * session generation failure. Respects the time budget when provided.
 */
export function buildDegradedSession(
  date: string,
  week: number,
  newVocabCount: number,
  budget?: SessionBudget,
): DailySession {
  const b = budget ?? sessionBudgetFor(30)
  const steps: SessionStep[] = []
  let index = 0
  if (b.include.srsReview) {
    steps.push({ id: stepId("srs-review", index++), kind: "srs-review" })
  }
  if (b.include.newVocab) {
    steps.push({
      id: stepId("new-vocab", index++),
      kind: "new-vocab",
      count: Math.min(newVocabCount, b.newVocabCount),
    })
  }
  if (steps.length === 0) {
    steps.push({ id: stepId("srs-review", 0), kind: "srs-review" })
  }
  return {
    date,
    curriculumWeek: week,
    steps,
    status: "ready",
    stepLogs: [],
    currentStepIndex: 0,
    degraded: true,
    estimatedMinutes: b.minutes,
    pace: b.pace,
  }
}

/** Shape expected from the session-bundle LLM call (before normalization). */
export interface RawSessionBundle {
  shadowing?: { text?: string; translation?: string }[]
  listeningText?: string
  grammar?: {
    title?: string
    explanation?: string
    examples?: string[]
    exercises?: {
      type?: string
      prompt?: string
      options?: string[]
      answer?: string
      explanation?: string
    }[]
  }
  speakingMission?: string
  targetWords?: string[]
}

function normalizeExercises(
  raw: NonNullable<NonNullable<RawSessionBundle["grammar"]>["exercises"]>,
  patternId: string,
): QuizQuestion[] {
  return raw
    .filter((e) => e.prompt && e.answer)
    .map((e, i) => {
      const type = e.type === "fill-blank" ? "fill-blank" : "multiple-choice"
      const question: QuizQuestion = {
        id: `${patternId}-ex-${i}`,
        type,
        prompt: e.prompt as string,
        answer: e.answer as string,
      }
      if (e.options?.length) question.options = e.options
      if (e.explanation) question.explanation = e.explanation
      return question
    })
}

function normalizeGrammar(
  raw: RawSessionBundle["grammar"],
  stamp: string,
  exerciseLimit: number,
): GrammarPattern | null {
  if (!raw?.title || !raw.explanation || exerciseLimit <= 0) return null
  const id = `session-grammar-${stamp}`
  const exercises = normalizeExercises(raw.exercises ?? [], id).slice(0, exerciseLimit)
  if (exercises.length === 0) return null
  return {
    id,
    title: raw.title,
    explanation: raw.explanation,
    examples: (raw.examples ?? []).filter(Boolean).slice(0, 2),
    exercises,
  }
}

/**
 * Turn a raw LLM bundle into a DailySession shaped by the time budget.
 * Short budgets drop heavy steps (listening/speaking/grammar) entirely.
 */
export function normalizeSessionBundle(
  raw: RawSessionBundle,
  opts: {
    date: string
    week: number
    newVocabCount: number
    budget?: SessionBudget
  },
): DailySession {
  const budget = opts.budget ?? sessionBudgetFor(30)
  const stamp = String(Date.now())
  const steps: SessionStep[] = []
  let index = 0

  if (budget.include.shadowing) {
    const sentences = (raw.shadowing ?? [])
      .filter((s) => s.text)
      .map((s) => ({
        text: s.text as string,
        translation: s.translation ?? "",
      }))
      .slice(0, budget.shadowingSentences)
    if (sentences.length > 0) {
      steps.push({ id: stepId("shadowing", index++), kind: "shadowing", sentences })
    }
  }

  if (budget.include.srsReview) {
    steps.push({ id: stepId("srs-review", index++), kind: "srs-review" })
  }

  if (budget.include.newVocab) {
    steps.push({
      id: stepId("new-vocab", index++),
      kind: "new-vocab",
      count: Math.min(opts.newVocabCount, budget.newVocabCount),
    })
  }

  if (budget.include.grammar) {
    const grammar = normalizeGrammar(raw.grammar, stamp, budget.grammarExerciseLimit)
    if (grammar) {
      steps.push({ id: stepId("grammar-quiz", index++), kind: "grammar-quiz", pattern: grammar })
    }
  }

  if (budget.include.listening && raw.listeningText?.trim()) {
    steps.push({
      id: stepId("listening", index++),
      kind: "listening",
      source: "tts-dictation",
      text: raw.listeningText.trim(),
    })
  }

  if (budget.include.speaking && raw.speakingMission?.trim()) {
    steps.push({
      id: stepId("speaking-mission", index++),
      kind: "speaking-mission",
      mission: raw.speakingMission.trim(),
      targetWords: (raw.targetWords ?? [])
        .filter(Boolean)
        .slice(0, budget.speakingTargetWords || 4),
    })
  }

  if (steps.length === 0) {
    return buildDegradedSession(opts.date, opts.week, opts.newVocabCount, budget)
  }

  return {
    date: opts.date,
    curriculumWeek: opts.week,
    steps,
    status: "ready",
    stepLogs: [],
    currentStepIndex: 0,
    degraded: false,
    estimatedMinutes: budget.minutes,
    pace: budget.pace,
  }
}

/** Shape of structured curriculum JSON from the dual curriculum call. */
export interface RawCurriculumPayload {
  markdown?: string
  weeks?: {
    week?: number
    theme?: string
    grammarFocus?: string[]
    vocabDomains?: string[]
    speakingGoal?: string
  }[]
}

export function normalizeStructuredCurriculum(
  raw: RawCurriculumPayload,
  durationMonths: number,
): { content: string; structured: StructuredCurriculum } {
  const content =
    typeof raw.markdown === "string" && raw.markdown.trim()
      ? raw.markdown.trim()
      : "# 커리큘럼\n\n(마크다운 본문이 비어 있습니다. 다시 생성해 주세요.)"

  const totalWeeks = Math.max(1, durationMonths * 4)
  const weeks: CurriculumWeek[] = (raw.weeks ?? [])
    .filter((w) => typeof w.week === "number" && w.theme)
    .map((w) => ({
      week: w.week as number,
      theme: w.theme as string,
      grammarFocus: w.grammarFocus ?? [],
      vocabDomains: w.vocabDomains ?? [],
      speakingGoal: w.speakingGoal ?? "",
    }))
    .sort((a, b) => a.week - b.week)

  // Pad missing weeks with placeholders so week lookup always works.
  if (weeks.length === 0) {
    for (let i = 1; i <= totalWeeks; i += 1) {
      weeks.push({
        week: i,
        theme: `${i}주차 회화`,
        grammarFocus: [],
        vocabDomains: [],
        speakingGoal: "일상 표현 연습",
      })
    }
  }

  return { content, structured: { weeks } }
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
 * pronunciationScore defaults to the average of step scores when present.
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
    if (typeof log.score === "number") pronunciationScores.push(log.score)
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
    pronunciationScore: Math.min(5, Math.max(1, pronunciationScore)),
    confidenceRating: Math.min(5, Math.max(1, confidenceRating)),
    notes,
  }
}

export function todaySessionKey(date: Date = new Date()): string {
  return localDateKey(date)
}

export function newVocabCountForProfile(profile: LearnerProfile): number {
  return sessionBudgetFor(profile.dailyMinutes).newVocabCount
}

export function srsLimitForProfile(profile: LearnerProfile): number {
  return sessionBudgetFor(profile.dailyMinutes).srsLimit
}

/** How many brand-new (box 0) words should stay buffered. */
export function vocabTopUpThreshold(profile: LearnerProfile): number {
  return newVocabCountForProfile(profile) * 3
}

export function needsVocabTopUp(vocab: VocabWord[], profile: LearnerProfile): boolean {
  const fresh = vocab.filter((w) => w.box === 0).length
  return fresh < vocabTopUpThreshold(profile)
}
