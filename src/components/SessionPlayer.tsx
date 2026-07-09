import { useEffect, useMemo, useRef, useState } from "react"
import {
  buildExercisesForStep,
  comboAfter,
  type ExerciseItem,
  xpFor,
  xpFromCounts,
} from "../lib/exercise"
import { sessionBudgetFor } from "../lib/session"
import { playCelebration, playCombo } from "../lib/sfx"
import { dueWords, newWordsQueue } from "../lib/srs"
import type { AppData, DailySession, SessionStep, StepLog } from "../types"
import {
  GameHeader,
  GrammarIntroCard,
  ListenTypeCard,
  MatchPairsCard,
  MissionChatCard,
  QuizCard,
  SpeakCard,
  useTts,
  VocabIntroCard,
  WordBankCard,
} from "./game"

const STEP_LABELS: Record<SessionStep["kind"], string> = {
  shadowing: "따라 말하기",
  "srs-review": "복습",
  "new-vocab": "새 단어",
  "grammar-quiz": "문법",
  listening: "듣기",
  "speaking-mission": "말하기 미션",
}

/** Exercise kinds that are content intros, not judged questions. */
const INTRO_KINDS = new Set(["vocab-intro", "grammar-intro", "speaking-mission"])
const INTRO_XP = 5

/**
 * Per-step exercise queues, keyed by `date:stepId`. Queues are built from the
 * live vocab state, which mutates as the learner reviews — rebuilding after a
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
  onReviewWord,
  onSendSpeaking,
  onEnsureSession,
}: {
  data: AppData
  session: DailySession | null
  onBegin: () => DailySession | null
  onRecordStep: (log: StepLog, advance: boolean) => void
  onCompleteSession: (confidence: number, notes?: string) => void
  onReviewWord: (wordId: string, remembered: boolean) => void
  onSendSpeaking: (
    messages: { role: "user" | "assistant"; content: string }[],
    mission: string,
    targetWords: string[],
  ) => Promise<string>
  onEnsureSession: () => Promise<DailySession>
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

  async function handlePrepare() {
    setPreparing(true)
    setError(null)
    try {
      await onEnsureSession()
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
          <p className="subtitle">앱이 오늘의 레슨을 준비합니다. 준비되면 바로 시작해요.</p>
          {error && <div className="error-banner">{error}</div>}
          <button
            type="button"
            className="game-btn primary big"
            onClick={() => void handlePrepare()}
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
        alreadySaved={finished}
        onComplete={(confidence) => {
          onCompleteSession(confidence)
          setFinished(true)
        }}
      />
    )
  }

  if (live.status === "ready") {
    return (
      <div className="screen game-screen">
        <div className="game-hero">
          <span className="game-hero-emoji">🚀</span>
          <h1>오늘 레슨 준비 완료</h1>
          <p className="subtitle">
            {live.curriculumWeek}주차
            {live.estimatedMinutes ? ` · 약 ${live.estimatedMinutes}분` : ""}
            {live.degraded ? " · 복습 중심 레슨" : ""}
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
              if (!onBegin()) void handlePrepare()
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
      onExerciseJudged={(firstTry, isIntro) => {
        if (isIntro) {
          setXp((v) => v + INTRO_XP)
          return
        }
        setJudged((n) => n + 1)
        if (firstTry) setFirstTryHits((n) => n + 1)
        setXp((v) => v + xpFor(firstTry, combo))
        const nextCombo = comboAfter(firstTry, combo)
        if (nextCombo > 0 && nextCombo % 5 === 0) playCombo()
        setCombo(nextCombo)
      }}
      onReviewWord={onReviewWord}
      onSendSpeaking={onSendSpeaking}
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
  onReviewWord,
  onSendSpeaking,
  onStepDone,
}: {
  data: AppData
  session: DailySession
  step: SessionStep
  tts: ReturnType<typeof useTts>
  xp: number
  combo: number
  onExerciseJudged: (firstTry: boolean, isIntro: boolean) => void
  onReviewWord: (wordId: string, remembered: boolean) => void
  onSendSpeaking: (
    messages: { role: "user" | "assistant"; content: string }[],
    mission: string,
    targetWords: string[],
  ) => Promise<string>
  onStepDone: (log: StepLog) => void
}) {
  const startedAt = useRef(Date.now())
  const resultsRef = useRef<{ firstTry: boolean; judged: boolean }[]>([])
  // Feed buildDailyLogFromSession's vocab counters (auto-logging).
  const reviewedRef = useRef(0)
  const learnedRef = useRef(0)
  const [index, setIndex] = useState(0)

  const budget = sessionBudgetFor(data.profile?.dailyMinutes ?? session.estimatedMinutes ?? 30)

  // The queue is built once per step per day (module cache) — reviews during
  // the step mutate data.vocab, and rebuilding would shift or empty the queue.
  // biome-ignore lint/correctness/useExhaustiveDependencies: cache key captures the step identity
  const exercises = useMemo<ExerciseItem[]>(
    () =>
      cachedExercises(`${session.date}:${step.id}`, () =>
        buildExercisesForStep(step, {
          // box 0 words belong to the new-vocab intro flow, not review.
          dueQueue: dueWords(data.vocab, data.vocab.length)
            .filter((w) => w.box > 0)
            .slice(0, budget.srsLimit),
          newQueue: newWordsQueue(data.vocab, budget.newVocabCount),
          vocabPool: data.vocab,
          shadowingLimit: budget.shadowingSentences,
          grammarExerciseLimit: budget.grammarExerciseLimit,
        }),
      ),
    [session.date, step.id],
  )

  const current = exercises[index]

  // Empty queue (e.g. no due words) — auto-complete the step.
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
          exercises: results.length,
          firstTry: judged.filter((r) => r.firstTry).length,
          reviewed: reviewedRef.current,
          learned: learnedRef.current,
        },
      })
    }
  }, [current, exercises.length])

  if (!current) return null

  const sessionProgress =
    (session.currentStepIndex + index / Math.max(1, exercises.length)) /
    Math.max(1, session.steps.length)

  function advance(firstTry: boolean) {
    const isIntro = current ? INTRO_KINDS.has(current.type) : false
    if (current?.type === "vocab-intro") learnedRef.current += 1
    resultsRef.current.push({ firstTry, judged: !isIntro })
    onExerciseJudged(firstTry, isIntro)
    setIndex((i) => i + 1)
  }

  const shadowingTexts =
    step.kind === "shadowing" ? step.sentences.map((s) => s.text) : data.vocab.map((w) => w.word)

  return (
    <div className="screen game-screen">
      <GameHeader progress={sessionProgress} xp={xp} combo={combo} label={STEP_LABELS[step.kind]} />
      {current.type === "word-bank" && (
        <WordBankCard
          key={index}
          sentence={current.sentence}
          translation={current.translation}
          distractors={shadowingTexts.filter((t) => t !== current.sentence).slice(0, 2)}
          tts={tts}
          onResult={advance}
        />
      )}
      {current.type === "speak" && (
        <SpeakCard
          key={index}
          text={current.text}
          translation={current.translation}
          tts={tts}
          sttEnabled={data.audio.sttEnabled}
          openaiKey={data.providers.openai.apiKey}
          onResult={advance}
        />
      )}
      {current.type === "match-pairs" && (
        <MatchPairsCard
          key={index}
          pairs={current.pairs}
          tts={tts}
          onPairResult={(wordId, firstTry) => {
            reviewedRef.current += 1
            onReviewWord(wordId, firstTry)
          }}
          onResult={advance}
        />
      )}
      {current.type === "vocab-intro" && (
        <VocabIntroCard key={index} word={current.word} tts={tts} onResult={advance} />
      )}
      {current.type === "quiz" && (
        <QuizCard
          key={index}
          question={current.question}
          context={current.context}
          tts={tts}
          onResult={(firstTry) => {
            // A meaning quiz right after a vocab intro doubles as that word's
            // first SRS touch.
            const wordId = current.question.id.startsWith("mc-")
              ? current.question.id.slice(3)
              : null
            if (wordId && data.vocab.some((w) => w.id === wordId && w.box === 0)) {
              onReviewWord(wordId, firstTry)
            }
            advance(firstTry)
          }}
        />
      )}
      {current.type === "grammar-intro" && (
        <GrammarIntroCard key={index} pattern={current.pattern} tts={tts} onResult={advance} />
      )}
      {current.type === "listen-type" && (
        <ListenTypeCard key={index} text={current.text} tts={tts} onResult={advance} />
      )}
      {current.type === "speaking-mission" && (
        <MissionChatCard
          key={index}
          mission={current.mission}
          targetWords={current.targetWords}
          onSendSpeaking={onSendSpeaking}
          onResult={advance}
        />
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
          (n, l) => n + xpFromCounts(l.meta?.exercises ?? 0, l.meta?.firstTry ?? 0),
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
            <p className="subtitle">오늘 말하기, 어땠어요?</p>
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
