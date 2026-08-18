import { useEffect, useMemo, useRef, useState } from "react"
import type { Pattern } from "../data/patterns"
import {
  buildExercisesForStep,
  comboAfter,
  type ExerciseItem,
  XP_CORRECT,
  XP_RETRY,
  xpFor,
  xpFromCounts,
} from "../lib/exercise"
import { type ExerciseKind, INTRO_XP, kindFor } from "../lib/exerciseKind"
import { DEFAULT_PATTERN_BY_NUM } from "../lib/patternExercise"
import { sessionBudgetFor } from "../lib/session"
import { playCelebration, playCombo } from "../lib/sfx"
import type { AppData, DailySession, SessionStep, StepLog } from "../types"
import {
  GameHeader,
  PatternCreateCard,
  PatternDialogueCard,
  PatternDialogueRecapCard,
  PatternIntroCard,
  PatternSpeakCard,
  QuizCard,
  useTts,
  WordBankCard,
} from "./game"

const STEP_LABELS: Record<SessionStep["kind"], string> = {
  shadowing: "따라 말하기",
  "srs-review": "복습",
  "new-vocab": "새 단어",
  "grammar-quiz": "문법",
  listening: "듣기",
  "speaking-mission": "말하기 미션",
  "new-patterns": "새 패턴",
  "pattern-review": "패턴 복습",
  "pattern-combine": "패턴 조합 대화",
}

/** XP for a full vs weak production attempt (self-graded, excluded from stats). */
const PRODUCTION_XP_FULL = XP_CORRECT
const PRODUCTION_XP_WEAK = XP_RETRY

/**
 * Per-step exercise queues, keyed by `date:stepId`. Queues are built from the
 * live pattern data, which mutates as the learner reviews — rebuilding after a
 * remount (StrictMode, HMR, navigating away and back) would produce a
 * different/empty queue and falsely auto-complete the step. The cache pins the
 * queue for the lifetime of the day's session.
 */
const stepQueueCache = new Map<string, ExerciseItem[]>()

function cachedExercises(key: string, build: () => ExerciseItem[]): ExerciseItem[] {
  const hit = stepQueueCache.get(key)
  if (hit) return hit
  const built = build()
  const [date] = key.split(":")
  for (const k of stepQueueCache.keys()) {
    if (!k.startsWith(`${date}:`)) stepQueueCache.delete(k)
  }
  stepQueueCache.set(key, built)
  return built
}

export function SessionPlayer({
  data,
  session,
  onBegin,
  onRecordStep,
  onCompleteSession,
  onReviewPattern,
  onEnsureSession,
}: {
  data: AppData
  session: DailySession | null
  onBegin: () => DailySession | null
  onRecordStep: (log: StepLog, advance: boolean) => void
  onCompleteSession: (confidence: number, notes?: string) => void
  onReviewPattern: (patternNum: number, remembered: boolean) => void
  onEnsureSession: () => DailySession
}) {
  const [preparing, setPreparing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [xp, setXp] = useState(0)
  const [combo, setCombo] = useState(0)
  const [judged, setJudged] = useState(0)
  const [firstTryHits, setFirstTryHits] = useState(0)
  const [finished, setFinished] = useState(false)

  const targetLanguage = data.profile?.targetLanguage ?? "영어"
  const tts = useTts(targetLanguage, data.audio, data.providers.openai.apiKey)
  const live = session

  // A mood/confidence rating already persisted for this session's date means the
  // celebration was completed before — re-entering the completed session must
  // show the "기록 완료" message instead of re-asking for a rating (which would
  // overwrite the stored confidenceRating on a second submit).
  const confidenceAlreadySaved = useMemo(
    () =>
      live !== null && data.dailyLogs.some((l) => l.date === live.date && l.confidenceRating > 0),
    [data.dailyLogs, live],
  )

  function handlePrepare() {
    setPreparing(true)
    setError(null)
    try {
      onEnsureSession()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setPreparing(false)
    }
  }

  if (!live) {
    return (
      <div className="screen game-screen">
        <div className="game-hero">
          <span className="game-hero-emoji">🌱</span>
          <h1>오늘의 학습</h1>
          <p className="subtitle">앱이 오늘의 패턴 레슨을 준비합니다. 준비되면 바로 시작해요.</p>
          {error && <div className="error-banner">{error}</div>}
          <button
            type="button"
            className="game-btn primary big"
            onClick={handlePrepare}
            disabled={preparing}
          >
            {preparing ? "레슨 준비 중..." : "오늘 레슨 준비하기"}
          </button>
        </div>
      </div>
    )
  }

  if (live.status === "done" || finished) {
    return (
      <Celebration
        session={live}
        xp={xp}
        judged={judged}
        firstTryHits={firstTryHits}
        alreadySaved={finished || confidenceAlreadySaved}
        onComplete={(confidence) => {
          onCompleteSession(confidence)
          setFinished(true)
        }}
      />
    )
  }

  if (live.status === "ready") {
    const newCount = live.steps.find((s) => s.kind === "new-patterns")?.patternIds.length ?? 0
    const reviewCount = live.steps.find((s) => s.kind === "pattern-review")?.patternIds.length ?? 0
    const combineCount =
      live.steps.find((s) => s.kind === "pattern-combine")?.patternIds.length ?? 0
    return (
      <div className="screen game-screen">
        <div className="game-hero">
          <span className="game-hero-emoji">🚀</span>
          <h1>오늘 레슨 준비 완료</h1>
          <p className="subtitle">
            {live.estimatedMinutes ? `약 ${live.estimatedMinutes}분` : ""}
            {newCount > 0 ? ` · 새 패턴 ${newCount}개` : ""}
            {reviewCount > 0 ? ` · 복습 ${reviewCount}개` : ""}
            {combineCount > 0 ? ` · 조합 대화 ${combineCount}턴` : ""}
          </p>
          <div className="game-step-preview">
            {live.steps.map((step) => (
              <span key={step.id} className="game-chip static">
                {STEP_LABELS[step.kind]}
              </span>
            ))}
          </div>
          {error && <div className="error-banner">{error}</div>}
          <button
            type="button"
            className="game-btn primary big"
            onClick={() => {
              setError(null)
              if (!onBegin()) handlePrepare()
            }}
          >
            시작하기
          </button>
        </div>
      </div>
    )
  }

  const step = live.steps[live.currentStepIndex]
  if (!step) {
    return (
      <div className="screen game-screen">
        <p className="empty-hint">진행할 단계가 없습니다.</p>
      </div>
    )
  }

  return (
    <StepRunner
      key={step.id}
      data={data}
      session={live}
      step={step}
      tts={tts}
      xp={xp}
      combo={combo}
      onExerciseJudged={(firstTry, kind) => {
        if (kind === "intro") {
          setXp((v) => v + INTRO_XP)
          return INTRO_XP
        }
        if (kind === "production") {
          // Self-graded output: full XP on a genuine attempt, reduced on weak.
          // Excluded from judged/accuracy/combo stats.
          const delta = firstTry ? PRODUCTION_XP_FULL : PRODUCTION_XP_WEAK
          setXp((v) => v + delta)
          return delta
        }
        setJudged((n) => n + 1)
        if (firstTry) setFirstTryHits((n) => n + 1)
        const delta = xpFor(firstTry, combo)
        setXp((v) => v + delta)
        const nextCombo = comboAfter(firstTry, combo)
        if (nextCombo > 0 && nextCombo % 5 === 0) playCombo()
        setCombo(nextCombo)
        return delta
      }}
      onReviewPattern={onReviewPattern}
      onStepDone={(log) => onRecordStep(log, true)}
    />
  )
}

function StepRunner({
  data,
  session,
  step,
  tts,
  xp,
  combo,
  onExerciseJudged,
  onReviewPattern,
  onStepDone,
}: {
  data: AppData
  session: DailySession
  step: SessionStep
  tts: ReturnType<typeof useTts>
  xp: number
  combo: number
  onExerciseJudged: (firstTry: boolean, kind: ExerciseKind) => number
  onReviewPattern: (patternNum: number, remembered: boolean) => void
  onStepDone: (log: StepLog) => void
}) {
  const startedAt = useRef(Date.now())
  const resultsRef = useRef<{ firstTry: boolean; judged: boolean }[]>([])
  const stepXpRef = useRef(0)
  const [index, setIndex] = useState(0)

  const budget = sessionBudgetFor(data.profile?.dailyMinutes ?? session.estimatedMinutes ?? 30)

  // The queue is built once per step per day (module cache) — reviews during
  // the step mutate data.patternStates, and rebuilding would shift the queue.
  // biome-ignore lint/correctness/useExhaustiveDependencies: cache key captures the step identity
  const exercises = useMemo<ExerciseItem[]>(
    () =>
      cachedExercises(`${session.date}:${step.id}`, () =>
        buildExercisesForStep(step, {
          dueQueue: [],
          newQueue: [],
          vocabPool: [],
          shadowingLimit: budget.shadowingSentences,
        }),
      ),
    [session.date, step.id],
  )

  const current = exercises[index]

  // Cross-pattern distractor sentences for word-bank chips (from the same step).
  const siblingSentences = useMemo(() => {
    if (step.kind !== "new-patterns") return []
    return step.patternIds
      .map((num) => DEFAULT_PATTERN_BY_NUM.get(num))
      .filter((p): p is Pattern => p !== undefined)
      .flatMap((p) => p.examples.map((e) => e.en))
  }, [step])

  // Stable reference for the current word-bank's distractor chips. Rebuilding
  // this array inline every render would invalidate WordBankCard's `useMemo`
  // and reshuffle the chip pool on every tap.
  const wordBankDistractors = useMemo(() => {
    if (current?.type !== "pattern-word-bank") return []
    return siblingSentences.filter((s) => s !== current.sentence).slice(0, 2)
  }, [siblingSentences, current])

  // Empty queue (e.g. nothing due) — auto-complete the step.
  // biome-ignore lint/correctness/useExhaustiveDependencies: fires only when the queue empties
  useEffect(() => {
    if (exercises.length === 0 || !current) {
      const results = resultsRef.current
      const judged = results.filter((r) => r.judged)
      const ratio = judged.length > 0 ? judged.filter((r) => r.firstTry).length / judged.length : 1
      onStepDone({
        stepId: step.id,
        seconds: Math.max(1, Math.round((Date.now() - startedAt.current) / 1000)),
        score: Math.max(1, Math.round(ratio * 5)),
        meta: {
          exercises: judged.length,
          firstTry: judged.filter((r) => r.firstTry).length,
          patternsIntroduced: step.kind === "new-patterns" ? step.patternIds.length : 0,
          patternsReviewed: step.kind === "pattern-review" ? step.patternIds.length : 0,
          xp: stepXpRef.current,
        },
      })
    }
  }, [current, exercises.length])

  if (!current) return null

  const sessionProgress =
    (session.currentStepIndex + index / Math.max(1, exercises.length)) /
    Math.max(1, session.steps.length)

  function advance(firstTry: boolean) {
    const kind = current ? kindFor(current.type) : "judged"
    resultsRef.current.push({ firstTry, judged: kind === "judged" })
    stepXpRef.current += onExerciseJudged(firstTry, kind)
    setIndex((i) => i + 1)
  }

  return (
    <div className="screen game-screen">
      <GameHeader progress={sessionProgress} xp={xp} combo={combo} label={STEP_LABELS[step.kind]} />
      {current.type === "pattern-intro" && (
        <PatternIntroCard key={index} pattern={current.pattern} tts={tts} onResult={advance} />
      )}
      {current.type === "pattern-word-bank" && (
        <WordBankCard
          key={index}
          sentence={current.sentence}
          translation={current.translation}
          distractors={wordBankDistractors}
          tts={tts}
          onResult={advance}
        />
      )}
      {current.type === "pattern-blank" && (
        <QuizCard
          key={index}
          question={current.question}
          context="빈칸에 알맞은 표현을 고르세요"
          tts={tts}
          onResult={(firstTry) => {
            // Blank quiz = the SRS "forgot?" trigger for this pattern.
            onReviewPattern(current.patternNum, firstTry)
            advance(firstTry)
          }}
        />
      )}
      {current.type === "pattern-meaning" && (
        <QuizCard
          key={index}
          question={current.question}
          context="이 문장의 뜻은?"
          tts={tts}
          onResult={(firstTry) => {
            // Review pass drives the spaced-repetition schedule.
            onReviewPattern(current.patternNum, firstTry)
            advance(firstTry)
          }}
        />
      )}
      {current.type === "pattern-create" && (
        <PatternCreateCard
          key={index}
          pattern={current.pattern}
          model={current.model}
          tts={tts}
          onResult={advance}
        />
      )}
      {current.type === "pattern-speak" && (
        <PatternSpeakCard
          key={index}
          pattern={current.pattern}
          sentence={current.sentence}
          translation={current.translation}
          tts={tts}
          onResult={advance}
        />
      )}
      {current.type === "pattern-dialogue-turn" && (
        <PatternDialogueCard
          key={index}
          speaker={current.speaker}
          patternNum={current.patternNum}
          patternTitle={current.patternTitle}
          sentence={current.sentence}
          translation={current.translation}
          distractors={current.distractors}
          tts={tts}
          onResult={advance}
        />
      )}
      {current.type === "pattern-dialogue-recap" && (
        <PatternDialogueRecapCard key={index} turns={current.turns} tts={tts} onResult={advance} />
      )}
    </div>
  )
}

const CONFIDENCE_EMOJI: { value: number; emoji: string; label: string }[] = [
  { value: 1, emoji: "😫", label: "어려웠어요" },
  { value: 2, emoji: "😕", label: "아직 헷갈려요" },
  { value: 3, emoji: "🙂", label: "괜찮았어요" },
  { value: 4, emoji: "😄", label: "자신 있어요" },
  { value: 5, emoji: "🤩", label: "완벽해요" },
]

function Celebration({
  session,
  xp,
  judged,
  firstTryHits,
  alreadySaved,
  onComplete,
}: {
  session: DailySession
  xp: number
  judged: number
  firstTryHits: number
  alreadySaved: boolean
  onComplete: (confidence: number) => void
}) {
  const [saved, setSaved] = useState(alreadySaved)

  useEffect(() => {
    playCelebration()
  }, [])

  const totalSeconds = session.stepLogs.reduce((n, l) => n + l.seconds, 0)
  const minutes = Math.max(1, Math.round(totalSeconds / 60))
  const accuracy = judged > 0 ? Math.round((firstTryHits / judged) * 100) : null
  const sessionXp =
    xp > 0
      ? xp
      : session.stepLogs.reduce(
          (n, l) => n + (l.meta?.xp ?? xpFromCounts(l.meta?.exercises ?? 0, l.meta?.firstTry ?? 0)),
          0,
        )

  return (
    <div className="screen game-screen">
      <div className="game-hero celebration">
        <span className="game-hero-emoji">🏆</span>
        <h1>레슨 완료!</h1>
        <div className="game-result-row">
          <div className="game-result-card xp">
            <span className="game-result-value">⚡ {sessionXp}</span>
            <span className="game-result-label">XP</span>
          </div>
          {accuracy !== null && (
            <div className="game-result-card accuracy">
              <span className="game-result-value">🎯 {accuracy}%</span>
              <span className="game-result-label">정확도</span>
            </div>
          )}
          <div className="game-result-card time">
            <span className="game-result-value">⏱ {minutes}분</span>
            <span className="game-result-label">학습 시간</span>
          </div>
        </div>
        {!saved ? (
          <div className="game-confidence">
            <p className="subtitle">오늘 학습, 어땠어요?</p>
            <div className="game-confidence-row">
              {CONFIDENCE_EMOJI.map((c) => (
                <button
                  type="button"
                  key={c.value}
                  className="game-emoji-btn"
                  title={c.label}
                  onClick={() => {
                    onComplete(c.value)
                    setSaved(true)
                  }}
                >
                  {c.emoji}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <p className="subtitle">기록 완료! 내일 또 만나요 🌙</p>
        )}
      </div>
    </div>
  )
}
