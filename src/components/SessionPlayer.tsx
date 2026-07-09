import { useEffect, useMemo, useRef, useState } from "react"
import {
  cancelSpeech,
  evaluatePronunciation,
  gradeDictation,
  guessBcp47,
  listVoices,
  missingVoiceHint,
  type RecordingHandle,
  speakText,
  startRecording,
  type TtsProvider,
} from "../lib/audio"
import { sessionBudgetFor } from "../lib/session"
import { dueWords, newWordsQueue } from "../lib/srs"
import type {
  AppData,
  AudioSettings,
  ChatMessage,
  DailySession,
  SessionStep,
  StepLog,
  VocabWord,
} from "../types"
import { QuizPlayer } from "./QuizPlayer"

const STEP_LABELS: Record<SessionStep["kind"], string> = {
  shadowing: "워밍업 쉐도잉",
  "srs-review": "SRS 복습",
  "new-vocab": "새 단어",
  "grammar-quiz": "문법 퀴즈",
  listening: "듣기 · 받아쓰기",
  "speaking-mission": "말하기 미션",
}

const RATES = [0.7, 0.85, 1, 1.1, 1.2] as const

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
  const [confidence, setConfidence] = useState(3)
  const [finished, setFinished] = useState(false)

  const live = session
  const targetLanguage = data.profile?.targetLanguage ?? "영어"
  const audio = data.audio
  const openaiKey = data.providers.openai.apiKey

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

  function handleStart() {
    setError(null)
    const started = onBegin()
    if (!started) {
      void handlePrepare()
    }
  }

  if (!live) {
    return (
      <div className="screen">
        <h1>오늘의 학습 세션</h1>
        <p className="subtitle">
          앱이 오늘의 세션을 준비합니다. 준비가 끝나면 바로 시작할 수 있습니다.
        </p>
        {error && <div className="error-banner">{error}</div>}
        <button type="button" onClick={handlePrepare} disabled={preparing}>
          {preparing ? "세션 준비 중..." : "오늘 세션 준비하기"}
        </button>
      </div>
    )
  }

  if (live.status === "done" || finished) {
    return (
      <div className="screen">
        <h1>오늘 세션 완료 🎉</h1>
        <p className="subtitle">
          {live.curriculumWeek}주차 · {live.steps.length}단계 완료
          {live.degraded ? " (오프라인/간이 세션)" : ""}
        </p>
        {!finished ? (
          <div className="session-finish-card">
            <p>오늘 회화 자신감은 어느 정도인가요?</p>
            <div className="confidence-row">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  className={confidence === n ? "confidence-btn active" : "confidence-btn"}
                  onClick={() => setConfidence(n)}
                >
                  {n}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                onCompleteSession(confidence)
                setFinished(true)
              }}
            >
              기록 저장하고 끝내기
            </button>
          </div>
        ) : (
          <div className="session-finish-card">
            <p className="empty-hint">기록이 저장되었습니다. 내일 또 만나요!</p>
            <div className="stat-grid">
              {live.stepLogs.map((log) => {
                const step = live.steps.find((s) => s.id === log.stepId)
                return (
                  <div key={log.stepId} className="stat-card">
                    <span className="stat-value">{Math.round(log.seconds / 60)}분</span>
                    <span className="stat-label">{step ? STEP_LABELS[step.kind] : log.stepId}</span>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>
    )
  }

  if (live.status === "ready") {
    return (
      <div className="screen">
        <h1>오늘 세션 준비 완료</h1>
        <p className="subtitle">
          {live.curriculumWeek}주차 · {live.steps.length}단계
          {live.estimatedMinutes ? ` · 약 ${live.estimatedMinutes}분` : ""}
          {live.pace === "micro" || live.pace === "short" ? " · 짧은 루틴" : ""}
          {live.degraded
            ? " · API 키 없음/생성 실패로 로컬 복습 세션입니다"
            : " · AI가 생성한 맞춤 세션"}
        </p>
        <ol className="session-step-list">
          {live.steps.map((step, i) => (
            <li key={step.id}>
              {i + 1}. {STEP_LABELS[step.kind]}
            </li>
          ))}
        </ol>
        {error && <div className="error-banner">{error}</div>}
        <button type="button" className="session-start-btn" onClick={handleStart}>
          오늘 세션 시작
        </button>
      </div>
    )
  }

  const step = live.steps[live.currentStepIndex]
  if (!step) {
    return (
      <div className="screen">
        <h1>세션 오류</h1>
        <p className="empty-hint">진행할 단계가 없습니다.</p>
      </div>
    )
  }

  return (
    <div className="screen">
      <div className="session-progress-bar">
        <div className="session-progress-meta">
          단계 {live.currentStepIndex + 1} / {live.steps.length} · {STEP_LABELS[step.kind]}
        </div>
        <div className="session-progress-track">
          <div
            className="session-progress-fill"
            style={{
              width: `${((live.currentStepIndex + 1) / live.steps.length) * 100}%`,
            }}
          />
        </div>
      </div>

      <StepRunner
        key={step.id}
        step={step}
        vocab={data.vocab}
        targetLanguage={targetLanguage}
        audio={audio}
        openaiKey={openaiKey}
        dailyMinutes={data.profile?.dailyMinutes ?? live.estimatedMinutes ?? 30}
        onReviewWord={onReviewWord}
        onSendSpeaking={onSendSpeaking}
        onFinish={(log) => onRecordStep(log, true)}
      />
    </div>
  )
}

function StepRunner({
  step,
  vocab,
  targetLanguage,
  audio,
  openaiKey,
  dailyMinutes,
  onReviewWord,
  onSendSpeaking,
  onFinish,
}: {
  step: SessionStep
  vocab: VocabWord[]
  targetLanguage: string
  audio: AudioSettings
  openaiKey: string
  dailyMinutes: number
  onReviewWord: (wordId: string, remembered: boolean) => void
  onSendSpeaking: (
    messages: { role: "user" | "assistant"; content: string }[],
    mission: string,
    targetWords: string[],
  ) => Promise<string>
  onFinish: (log: StepLog) => void
}) {
  const startedAt = useRef(Date.now())
  const budget = sessionBudgetFor(dailyMinutes)

  function secondsElapsed(): number {
    return Math.max(1, Math.round((Date.now() - startedAt.current) / 1000))
  }

  function finish(partial: Omit<StepLog, "stepId" | "seconds"> & { seconds?: number } = {}) {
    onFinish({
      stepId: step.id,
      seconds: partial.seconds ?? secondsElapsed(),
      ...(partial.score !== undefined ? { score: partial.score } : {}),
      ...(partial.meta ? { meta: partial.meta } : {}),
    })
  }

  if (step.kind === "shadowing") {
    return (
      <ShadowingStep
        sentences={step.sentences.slice(0, budget.shadowingSentences)}
        targetLanguage={targetLanguage}
        audio={audio}
        openaiKey={openaiKey}
        onDone={(score) => finish({ score })}
      />
    )
  }
  if (step.kind === "srs-review") {
    return (
      <VocabFlashStep
        title="SRS 복습"
        words={dueWords(vocab, budget.srsLimit)}
        emptyHint="오늘 복습할 단어가 없습니다. 다음으로 넘어가세요."
        onReviewWord={onReviewWord}
        onDone={(reviewed) => finish({ meta: { reviewed } })}
      />
    )
  }
  if (step.kind === "new-vocab") {
    return (
      <VocabFlashStep
        title="새 단어 학습"
        words={newWordsQueue(vocab, Math.min(step.count, budget.newVocabCount))}
        emptyHint="새 단어 큐가 비어 있습니다. 대시보드 자동화 또는 어휘 화면에서 단어를 생성하세요."
        onReviewWord={onReviewWord}
        onDone={(learned) => finish({ meta: { learned } })}
      />
    )
  }
  if (step.kind === "grammar-quiz") {
    return (
      <div className="session-step">
        <h2>{step.pattern.title}</h2>
        <p className="subtitle">{step.pattern.explanation}</p>
        <ul className="md-list">
          {step.pattern.examples.map((ex) => (
            <li key={ex}>{ex}</li>
          ))}
        </ul>
        <div className="quiz-panel">
          <QuizPlayer
            questions={step.pattern.exercises}
            onComplete={(result) => {
              const score = result.total > 0 ? Math.round((result.correct / result.total) * 5) : 3
              finish({ score: Math.max(1, score) })
            }}
          />
        </div>
      </div>
    )
  }
  if (step.kind === "listening") {
    return (
      <ListeningStep
        text={step.text ?? ""}
        targetLanguage={targetLanguage}
        audio={audio}
        openaiKey={openaiKey}
        onDone={(score) => finish({ score })}
      />
    )
  }
  return (
    <SpeakingMissionStep
      mission={step.mission}
      targetWords={step.targetWords}
      onSendSpeaking={onSendSpeaking}
      onDone={() => finish({})}
    />
  )
}

function useTtsControls(targetLanguage: string, audio: AudioSettings, openaiKey: string) {
  const lang = useMemo(() => guessBcp47(targetLanguage), [targetLanguage])
  const [rate, setRate] = useState(1)
  const [playing, setPlaying] = useState(false)
  const [voiceHint, setVoiceHint] = useState<string | null>(null)
  const [ttsError, setTtsError] = useState<string | null>(null)

  useEffect(() => {
    const refresh = () => setVoiceHint(missingVoiceHint(lang, listVoices()))
    refresh()
    if (typeof window !== "undefined" && window.speechSynthesis) {
      window.speechSynthesis.onvoiceschanged = refresh
    }
    return () => {
      cancelSpeech()
      if (typeof window !== "undefined" && window.speechSynthesis) {
        window.speechSynthesis.onvoiceschanged = null
      }
    }
  }, [lang])

  async function play(text: string) {
    if (!text.trim()) return
    setPlaying(true)
    setTtsError(null)
    try {
      await speakText(text, {
        provider: audio.ttsProvider as TtsProvider,
        lang,
        rate,
        openaiApiKey: openaiKey,
      })
    } catch (err) {
      setTtsError(err instanceof Error ? err.message : String(err))
    } finally {
      setPlaying(false)
    }
  }

  function stop() {
    cancelSpeech()
    setPlaying(false)
  }

  return { lang, rate, setRate, playing, voiceHint, ttsError, play, stop }
}

function TtsToolbar({
  rate,
  setRate,
  playing,
  onPlay,
  onStop,
  voiceHint,
  ttsError,
  playLabel = "재생",
}: {
  rate: number
  setRate: (n: number) => void
  playing: boolean
  onPlay: () => void
  onStop: () => void
  voiceHint: string | null
  ttsError: string | null
  playLabel?: string
}) {
  return (
    <div className="tts-toolbar">
      <div className="tts-controls">
        <button type="button" onClick={onPlay} disabled={playing}>
          {playing ? "재생 중..." : playLabel}
        </button>
        <button type="button" className="ghost-btn tight" onClick={onStop} disabled={!playing}>
          중지
        </button>
        <label className="rate-label">
          속도
          <select value={rate} onChange={(e) => setRate(Number(e.target.value))}>
            {RATES.map((r) => (
              <option key={r} value={r}>
                {r.toFixed(2)}x
              </option>
            ))}
          </select>
        </label>
      </div>
      {voiceHint && <p className="audio-hint">{voiceHint}</p>}
      {ttsError && <div className="error-banner">{ttsError}</div>}
    </div>
  )
}

function ShadowingStep({
  sentences,
  targetLanguage,
  audio,
  openaiKey,
  onDone,
}: {
  sentences: { text: string; translation: string }[]
  targetLanguage: string
  audio: AudioSettings
  openaiKey: string
  onDone: (score: number) => void
}) {
  const [index, setIndex] = useState(0)
  const [ratings, setRatings] = useState<number[]>([])
  const [recording, setRecording] = useState(false)
  const [analyzing, setAnalyzing] = useState(false)
  const [feedback, setFeedback] = useState<{
    score: number
    transcript?: string
    tip?: string
    source: "stt" | "self"
  } | null>(null)
  const [recordError, setRecordError] = useState<string | null>(null)
  const recorderRef = useRef<RecordingHandle | null>(null)
  const tts = useTtsControls(targetLanguage, audio, openaiKey)
  const current = sentences[index]
  const sentenceText = current?.text ?? ""
  const sttAvailable = audio.sttEnabled && !!openaiKey && !!window.api?.stt

  // Reset per-sentence recording state when the learner advances.
  // biome-ignore lint/correctness/useExhaustiveDependencies: intentionally keyed on sentence index
  useEffect(() => {
    setFeedback(null)
    setRecordError(null)
    recorderRef.current?.cancel()
    recorderRef.current = null
    setRecording(false)
  }, [index])

  if (!current) {
    const avg =
      ratings.length > 0 ? Math.round(ratings.reduce((a, b) => a + b, 0) / ratings.length) : 3
    return (
      <div className="session-step">
        <h2>쉐도잉 완료</h2>
        <p className="subtitle">평균 발음 점수: {avg}/5</p>
        <button type="button" onClick={() => onDone(avg)}>
          다음 단계
        </button>
      </div>
    )
  }

  function acceptScore(score: number) {
    setRatings((r) => [...r, score])
    setIndex((i) => i + 1)
  }

  async function toggleRecord() {
    setRecordError(null)
    if (recording && recorderRef.current) {
      setRecording(false)
      setAnalyzing(true)
      try {
        const blob = await recorderRef.current.stop()
        recorderRef.current = null
        if (sttAvailable) {
          const result = await evaluatePronunciation({
            expected: sentenceText,
            apiKey: openaiKey,
            audioBlob: blob,
            language: tts.lang,
          })
          const next: {
            score: number
            transcript?: string
            tip?: string
            source: "stt" | "self"
          } = {
            score: result.score,
            source: "stt",
          }
          if (result.transcript) next.transcript = result.transcript
          if (result.tip) next.tip = result.tip
          setFeedback(next)
        } else {
          setFeedback({ score: 3, source: "self" })
          setRecordError(
            openaiKey
              ? "STT가 비활성화되어 있습니다. 아래에서 자가 평가하세요."
              : "OpenAI API 키가 없어 STT를 쓸 수 없습니다. 아래에서 자가 평가하세요.",
          )
        }
      } catch (err) {
        setRecordError(err instanceof Error ? err.message : String(err))
        setFeedback({ score: 3, source: "self" })
      } finally {
        setAnalyzing(false)
      }
      return
    }

    try {
      recorderRef.current = await startRecording()
      setRecording(true)
      setFeedback(null)
    } catch (err) {
      setRecordError(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <div className="session-step">
      <h2>워밍업 쉐도잉</h2>
      <p className="subtitle">
        TTS를 듣고 따라 말한 뒤, 녹음하거나 자가 평가하세요. ({index + 1}/{sentences.length})
      </p>
      <div className="shadow-card">
        <p className="shadow-text">{current.text}</p>
        <p className="shadow-translation">{current.translation}</p>
      </div>

      <TtsToolbar
        rate={tts.rate}
        setRate={tts.setRate}
        playing={tts.playing}
        onPlay={() => void tts.play(current.text)}
        onStop={tts.stop}
        voiceHint={tts.voiceHint}
        ttsError={tts.ttsError}
        playLabel="문장 재생"
      />

      <div className="record-row">
        <button
          type="button"
          className={recording ? "danger" : undefined}
          onClick={() => void toggleRecord()}
          disabled={analyzing}
        >
          {analyzing ? "분석 중..." : recording ? "녹음 중지 · 채점" : "녹음하며 따라 말하기"}
        </button>
        {sttAvailable && <span className="audio-badge">STT 활성</span>}
      </div>
      {recordError && <div className="error-banner">{recordError}</div>}

      {feedback?.source === "stt" && (
        <div className="quiz-feedback correct">
          <p>
            STT 점수: {feedback.score}/5
            {feedback.transcript ? ` · 인식: “${feedback.transcript}”` : ""}
          </p>
          {feedback.tip && <p className="quiz-explanation">{feedback.tip}</p>}
          <button type="button" onClick={() => acceptScore(feedback.score)}>
            다음 문장
          </button>
        </div>
      )}

      <p className="subtitle">발음 자가 평가 (STT 없을 때 또는 재평가)</p>
      <div className="confidence-row">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" className="confidence-btn" onClick={() => acceptScore(n)}>
            {n}
          </button>
        ))}
      </div>
    </div>
  )
}

function VocabFlashStep({
  title,
  words,
  emptyHint,
  onReviewWord,
  onDone,
}: {
  title: string
  words: VocabWord[]
  emptyHint: string
  onReviewWord: (wordId: string, remembered: boolean) => void
  onDone: (count: number) => void
}) {
  const [queue, setQueue] = useState(words)
  const [showAnswer, setShowAnswer] = useState(false)
  const [doneCount, setDoneCount] = useState(0)
  const current = queue[0]

  if (!current) {
    return (
      <div className="session-step">
        <h2>{title}</h2>
        <p className="empty-hint">{emptyHint}</p>
        <p className="subtitle">처리한 단어: {doneCount}개</p>
        <button type="button" onClick={() => onDone(doneCount)}>
          다음 단계
        </button>
      </div>
    )
  }

  function answer(remembered: boolean) {
    if (!current) return
    onReviewWord(current.id, remembered)
    setDoneCount((c) => c + 1)
    setShowAnswer(false)
    setQueue((q) => q.slice(1))
  }

  return (
    <div className="session-step">
      <h2>{title}</h2>
      <p className="subtitle">
        남은 {queue.length}개 · 완료 {doneCount}개
      </p>
      <div className="flashcard">
        <div className="flashcard-rank">#{current.rank}</div>
        <div className="flashcard-word">{current.word}</div>
        {showAnswer ? (
          <div className="flashcard-answer">
            <p className="flashcard-meaning">{current.meaning}</p>
            <p className="flashcard-example">{current.example}</p>
            <div className="flashcard-actions">
              <button type="button" className="danger" onClick={() => answer(false)}>
                기억 안 남
              </button>
              <button type="button" className="success" onClick={() => answer(true)}>
                기억함
              </button>
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => setShowAnswer(true)}>
            뜻 확인하기
          </button>
        )}
      </div>
      <button type="button" className="ghost-btn" onClick={() => onDone(doneCount)}>
        이 단계 건너뛰기
      </button>
    </div>
  )
}

function ListeningStep({
  text,
  targetLanguage,
  audio,
  openaiKey,
  onDone,
}: {
  text: string
  targetLanguage: string
  audio: AudioSettings
  openaiKey: string
  onDone: (score: number) => void
}) {
  const [revealed, setRevealed] = useState(false)
  const [attempt, setAttempt] = useState("")
  const [score, setScore] = useState<number | null>(null)
  const tts = useTtsControls(targetLanguage, audio, openaiKey)

  function grade() {
    setScore(gradeDictation(text, attempt))
  }

  return (
    <div className="session-step">
      <h2>듣기 · 받아쓰기</h2>
      <p className="subtitle">
        TTS로 문장을 들은 뒤 받아 적어 보세요. 원문은 힌트로 열 수 있습니다.
      </p>

      <TtsToolbar
        rate={tts.rate}
        setRate={tts.setRate}
        playing={tts.playing}
        onPlay={() => void tts.play(text)}
        onStop={tts.stop}
        voiceHint={tts.voiceHint}
        ttsError={tts.ttsError}
        playLabel="다시 듣기"
      />

      {!revealed ? (
        <>
          <button type="button" className="ghost-btn" onClick={() => setRevealed(true)}>
            원문 힌트 보기
          </button>
          <label className="notes-field">
            받아쓰기
            <textarea
              rows={3}
              value={attempt}
              onChange={(e) => setAttempt(e.target.value)}
              placeholder="들은 내용을 입력하세요"
            />
          </label>
          <button type="button" onClick={grade} disabled={!attempt.trim()}>
            채점하기
          </button>
        </>
      ) : (
        <div className="shadow-card">
          <p className="shadow-text">{text}</p>
        </div>
      )}
      {score !== null && (
        <div className="quiz-feedback correct">
          <p>
            점수: {score}/5 · 정답: {text}
          </p>
          <button type="button" onClick={() => onDone(score)}>
            다음 단계
          </button>
        </div>
      )}
      {score === null && revealed && (
        <button type="button" className="ghost-btn" onClick={() => onDone(3)}>
          그냥 넘어가기
        </button>
      )}
    </div>
  )
}

function SpeakingMissionStep({
  mission,
  targetWords,
  onSendSpeaking,
  onDone,
}: {
  mission: string
  targetWords: string[]
  onSendSpeaking: (
    messages: { role: "user" | "assistant"; content: string }[],
    mission: string,
    targetWords: string[],
  ) => Promise<string>
  onDone: () => void
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [draft, setDraft] = useState("")
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const historyForApi = useMemo(
    () => messages.map((m) => ({ role: m.role, content: m.content })),
    [messages],
  )

  async function send() {
    if (!draft.trim() || sending) return
    const userMsg: ChatMessage = {
      role: "user",
      content: draft.trim(),
      createdAt: new Date().toISOString(),
    }
    const next = [...messages, userMsg]
    setMessages(next)
    setDraft("")
    setSending(true)
    setError(null)
    try {
      const reply = await onSendSpeaking(
        next.map((m) => ({ role: m.role, content: m.content })),
        mission,
        targetWords,
      )
      setMessages((m) => [
        ...m,
        { role: "assistant", content: reply, createdAt: new Date().toISOString() },
      ])
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="session-step">
      <h2>말하기 미션</h2>
      <p className="subtitle">{mission}</p>
      {targetWords.length > 0 && (
        <p className="target-words">유도 단어: {targetWords.join(" · ")}</p>
      )}
      <div className="chat-window session-chat">
        {messages.length === 0 && (
          <p className="empty-hint">미션 상황에서 목표 언어로 먼저 말해보세요.</p>
        )}
        {messages.map((msg, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: timestamps can collide
          <div key={`${msg.createdAt}-${i}`} className={`chat-bubble ${msg.role}`}>
            {msg.content}
          </div>
        ))}
        {sending && <div className="chat-bubble assistant">코치가 답변 중...</div>}
      </div>
      {error && <div className="error-banner">{error}</div>}
      <div className="chat-input">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="목표 언어로 입력..."
          onKeyDown={(e) => {
            if (e.key === "Enter") void send()
          }}
        />
        <button type="button" onClick={() => void send()} disabled={sending}>
          전송
        </button>
      </div>
      <button
        type="button"
        className="session-start-btn"
        onClick={onDone}
        disabled={historyForApi.length === 0 && !error}
      >
        미션 마치고 다음
      </button>
      {historyForApi.length === 0 && (
        <button type="button" className="ghost-btn" onClick={onDone}>
          API 없이 건너뛰기
        </button>
      )}
    </div>
  )
}
