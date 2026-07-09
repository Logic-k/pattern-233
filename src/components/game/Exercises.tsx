import { type ReactNode, useMemo, useRef, useState } from "react"
import { evaluatePronunciation, type RecordingHandle, startRecording } from "../../lib/audio"
import {
  type BankToken,
  buildWordBank,
  charDiff,
  checkWordBank,
  diffAccuracy,
  type MatchPair,
  shuffleWith,
} from "../../lib/exercise"
import { playCorrect, playTap, playWrong } from "../../lib/sfx"
import type { ChatMessage, GrammarPattern, QuizQuestion, VocabWord } from "../../types"
import {
  consoleText,
  FeedbackSheet,
  praiseText,
  SpeakerButton,
  type TtsHandle,
  useAutoSpeak,
} from "./GameKit"

/**
 * One component per exercise type. Every card follows the same contract:
 * render a single focused question, judge it immediately with a green/red
 * feedback sheet, then call `onResult(firstTryCorrect)` when the learner
 * taps continue. Intro-style cards always report `true`.
 */

function ExerciseShell({
  instruction,
  children,
  footer,
}: {
  instruction: string
  children: ReactNode
  footer?: ReactNode
}) {
  return (
    <div className="game-exercise">
      <p className="game-instruction">{instruction}</p>
      {children}
      {footer && <div className="game-footer">{footer}</div>}
    </div>
  )
}

// --- Word bank ---------------------------------------------------------------

export function WordBankCard({
  sentence,
  translation,
  distractors,
  tts,
  onResult,
}: {
  sentence: string
  translation: string
  distractors: string[]
  tts: TtsHandle
  onResult: (firstTry: boolean) => void
}) {
  const exercise = useMemo(() => buildWordBank(sentence, distractors), [sentence, distractors])
  const [chosen, setChosen] = useState<BankToken[]>([])
  const [verdict, setVerdict] = useState<"correct" | "wrong" | null>(null)

  const remaining = exercise.bank.filter((t) => !chosen.some((c) => c.id === t.id))

  function pick(token: BankToken) {
    playTap()
    void tts.play(token.text)
    setChosen((c) => [...c, token])
  }

  function unpick(token: BankToken) {
    playTap()
    setChosen((c) => c.filter((t) => t.id !== token.id))
  }

  function check() {
    const ok = checkWordBank(
      exercise,
      chosen.map((t) => t.text),
    )
    setVerdict(ok ? "correct" : "wrong")
    if (ok) void tts.play(sentence)
  }

  return (
    <ExerciseShell
      instruction="아래 뜻에 맞게 문장을 조립하세요"
      footer={
        !verdict && (
          <button
            type="button"
            className="game-btn primary"
            disabled={chosen.length === 0}
            onClick={check}
          >
            확인
          </button>
        )
      }
    >
      <div className="game-prompt-row">
        <SpeakerButton tts={tts} text={sentence} size="small" />
        <p className="game-translation">{translation}</p>
      </div>
      <div className="game-answer-line">
        {chosen.length === 0 && <span className="game-answer-placeholder">단어를 탭하세요</span>}
        {chosen.map((t) => (
          <button type="button" key={t.id} className="game-chip chosen" onClick={() => unpick(t)}>
            {t.text}
          </button>
        ))}
      </div>
      <div className="game-bank">
        {remaining.map((t) => (
          <button type="button" key={t.id} className="game-chip" onClick={() => pick(t)}>
            {t.text}
          </button>
        ))}
      </div>
      {verdict && (
        <FeedbackSheet
          status={verdict}
          title={verdict === "correct" ? praiseText() : consoleText()}
          detail={verdict === "wrong" ? sentence : undefined}
          onAction={() => onResult(verdict === "correct")}
        />
      )}
    </ExerciseShell>
  )
}

// --- Match pairs -------------------------------------------------------------

export function MatchPairsCard({
  pairs,
  onPairResult,
  onResult,
  tts,
}: {
  pairs: MatchPair[]
  onPairResult: (wordId: string, firstTry: boolean) => void
  onResult: (firstTry: boolean) => void
  tts: TtsHandle
}) {
  const rightSide = useMemo(() => shuffleWith(pairs), [pairs])
  const [selectedLeft, setSelectedLeft] = useState<string | null>(null)
  const [selectedRight, setSelectedRight] = useState<string | null>(null)
  const [matched, setMatched] = useState<Set<string>>(new Set())
  const [missed, setMissed] = useState<Set<string>>(new Set())
  const [shaking, setShaking] = useState<string | null>(null)
  const done = matched.size === pairs.length

  function judge(leftId: string, rightId: string) {
    if (leftId === rightId) {
      playCorrect()
      onPairResult(leftId, !missed.has(leftId))
      setMatched((m) => new Set([...m, leftId]))
    } else {
      playWrong()
      setMissed((m) => new Set([...m, leftId]))
      setShaking(`${leftId}:${rightId}`)
      window.setTimeout(() => setShaking(null), 450)
    }
    setSelectedLeft(null)
    setSelectedRight(null)
  }

  function tapLeft(pair: MatchPair) {
    if (matched.has(pair.id)) return
    playTap()
    void tts.play(pair.left)
    if (selectedRight) judge(pair.id, selectedRight)
    else setSelectedLeft(pair.id)
  }

  function tapRight(pair: MatchPair) {
    if (matched.has(pair.id)) return
    playTap()
    if (selectedLeft) judge(selectedLeft, pair.id)
    else setSelectedRight(pair.id)
  }

  function chipClass(id: string, side: "l" | "r", selected: boolean) {
    const parts = ["game-chip", "match"]
    if (matched.has(id)) parts.push("matched")
    if (selected) parts.push("selected")
    if (
      shaking &&
      ((side === "l" && shaking.startsWith(id)) || (side === "r" && shaking.endsWith(id)))
    )
      parts.push("shake")
    return parts.join(" ")
  }

  return (
    <ExerciseShell instruction="단어와 뜻을 짝지어 보세요">
      <div className="game-match-grid">
        <div className="game-match-col">
          {pairs.map((p) => (
            <button
              type="button"
              key={`l-${p.id}`}
              className={chipClass(p.id, "l", selectedLeft === p.id)}
              onClick={() => tapLeft(p)}
              disabled={matched.has(p.id)}
            >
              {p.left}
            </button>
          ))}
        </div>
        <div className="game-match-col">
          {rightSide.map((p) => (
            <button
              type="button"
              key={`r-${p.id}`}
              className={chipClass(p.id, "r", selectedRight === p.id)}
              onClick={() => tapRight(p)}
              disabled={matched.has(p.id)}
            >
              {p.right}
            </button>
          ))}
        </div>
      </div>
      {done && (
        <FeedbackSheet
          status="correct"
          title={
            missed.size === 0
              ? "완벽하게 다 맞췄어요!"
              : `짝맞추기 완료! (${pairs.length - missed.size}/${pairs.length} 한 번에)`
          }
          onAction={() => onResult(missed.size === 0)}
        />
      )}
    </ExerciseShell>
  )
}

// --- Listen & type -----------------------------------------------------------

export function ListenTypeCard({
  text,
  tts,
  onResult,
}: {
  text: string
  tts: TtsHandle
  onResult: (firstTry: boolean) => void
}) {
  const [attempt, setAttempt] = useState("")
  const [verdict, setVerdict] = useState<"correct" | "wrong" | null>(null)
  useAutoSpeak(tts, text, true)

  function check() {
    const ok = diffAccuracy(text, attempt) >= 0.85
    setVerdict(ok ? "correct" : "wrong")
  }

  const segments = verdict ? charDiff(text, attempt) : []

  return (
    <ExerciseShell
      instruction="잘 듣고 들리는 대로 입력하세요"
      footer={
        !verdict && (
          <button
            type="button"
            className="game-btn primary"
            disabled={!attempt.trim()}
            onClick={check}
          >
            확인
          </button>
        )
      }
    >
      <div className="game-speaker-row">
        <SpeakerButton tts={tts} text={text} />
        <SpeakerButton tts={tts} text={text} slow />
      </div>
      <textarea
        className="game-type-input"
        rows={3}
        value={attempt}
        onChange={(e) => setAttempt(e.target.value)}
        placeholder="들리는 대로 입력..."
      />
      {verdict && (
        <FeedbackSheet
          status={verdict}
          title={verdict === "correct" ? praiseText() : consoleText()}
          onAction={() => onResult(verdict === "correct")}
        >
          <p className="game-diff">
            {segments.map((s, i) => (
              <span
                // biome-ignore lint/suspicious/noArrayIndexKey: segments are positional
                key={i}
                className={s.match ? "diff-hit" : "diff-miss"}
              >
                {s.text}
              </span>
            ))}
          </p>
        </FeedbackSheet>
      )}
    </ExerciseShell>
  )
}

// --- Speak (shadowing) ---------------------------------------------------------

export function SpeakCard({
  text,
  translation,
  tts,
  sttEnabled,
  openaiKey,
  onResult,
}: {
  text: string
  translation: string
  tts: TtsHandle
  sttEnabled: boolean
  openaiKey: string
  onResult: (firstTry: boolean) => void
}) {
  const [recording, setRecording] = useState(false)
  const [analyzing, setAnalyzing] = useState(false)
  const [verdict, setVerdict] = useState<{
    status: "correct" | "wrong"
    detail?: string
  } | null>(null)
  const recorderRef = useRef<RecordingHandle | null>(null)
  useAutoSpeak(tts, text, true)

  const sttAvailable = sttEnabled && !!openaiKey && !!window.api?.stt

  async function toggleRecord() {
    if (recording && recorderRef.current) {
      setRecording(false)
      setAnalyzing(true)
      try {
        const blob = await recorderRef.current.stop()
        recorderRef.current = null
        const result = await evaluatePronunciation({
          expected: text,
          apiKey: openaiKey,
          audioBlob: blob,
          language: tts.lang,
        })
        const pass = result.score >= 3
        setVerdict({
          status: pass ? "correct" : "wrong",
          detail:
            `발음 점수 ${result.score}/5` +
            (result.transcript ? ` · 인식: “${result.transcript}”` : "") +
            (result.tip ? ` · ${result.tip}` : ""),
        })
      } catch {
        // Recording/STT failed — never block the learner on infrastructure.
        setVerdict({ status: "correct", detail: "채점을 건너뛰었어요. 잘 따라 말했다면 계속!" })
      } finally {
        setAnalyzing(false)
      }
      return
    }
    try {
      recorderRef.current = await startRecording()
      setRecording(true)
    } catch {
      setVerdict({ status: "correct", detail: "마이크를 쓸 수 없어요. 소리 내어 따라 말해보세요!" })
    }
  }

  return (
    <ExerciseShell
      instruction="문장을 듣고 소리 내어 따라 말하세요"
      footer={
        !verdict &&
        (sttAvailable ? (
          <button
            type="button"
            className={recording ? "game-btn danger" : "game-btn primary"}
            onClick={() => void toggleRecord()}
            disabled={analyzing}
          >
            {analyzing ? "채점 중..." : recording ? "⏹ 말하기 끝" : "🎤 말하기"}
          </button>
        ) : (
          <button type="button" className="game-btn primary" onClick={() => onResult(true)}>
            따라 말했어요 ✓
          </button>
        ))
      }
    >
      <div className="game-sentence-card">
        <div className="game-prompt-row">
          <SpeakerButton tts={tts} text={text} size="small" />
          <p className="game-sentence">{text}</p>
        </div>
        <p className="game-translation">{translation}</p>
        <SpeakerButton tts={tts} text={text} slow size="small" />
      </div>
      {verdict && (
        <FeedbackSheet
          status={verdict.status}
          title={verdict.status === "correct" ? praiseText() : "한 번 더 연습해봐요"}
          detail={verdict.detail}
          onAction={() => onResult(verdict.status === "correct")}
        />
      )}
    </ExerciseShell>
  )
}

// --- Vocab intro ---------------------------------------------------------------

export function VocabIntroCard({
  word,
  tts,
  onResult,
}: {
  word: VocabWord
  tts: TtsHandle
  onResult: (firstTry: boolean) => void
}) {
  useAutoSpeak(tts, word.word, true)
  return (
    <ExerciseShell
      instruction="새로운 단어예요"
      footer={
        <button type="button" className="game-btn primary" onClick={() => onResult(true)}>
          알겠어요!
        </button>
      }
    >
      <div className="game-vocab-card">
        <div className="game-prompt-row">
          <SpeakerButton tts={tts} text={word.word} size="small" />
          <span className="game-vocab-word">{word.word}</span>
        </div>
        <p className="game-vocab-meaning">{word.meaning}</p>
        <div className="game-prompt-row example">
          <SpeakerButton tts={tts} text={word.example.split("(")[0] ?? word.example} size="small" />
          <p className="game-vocab-example">{word.example}</p>
        </div>
      </div>
    </ExerciseShell>
  )
}

// --- Quiz (multiple choice / fill blank) ----------------------------------------

export function QuizCard({
  question,
  context,
  tts,
  onResult,
}: {
  question: QuizQuestion
  context?: string | undefined
  tts: TtsHandle
  onResult: (firstTry: boolean) => void
}) {
  const [selected, setSelected] = useState<string | null>(null)
  const [typed, setTyped] = useState("")
  const [verdict, setVerdict] = useState<"correct" | "wrong" | null>(null)

  const isMc = question.type === "multiple-choice" && (question.options?.length ?? 0) > 0

  function check() {
    const answer = isMc ? selected : typed
    if (answer === null) return
    const ok = answer.trim().toLowerCase() === question.answer.trim().toLowerCase()
    setVerdict(ok ? "correct" : "wrong")
  }

  return (
    <ExerciseShell
      instruction={context ? `${context} · 문제를 풀어보세요` : "문제를 풀어보세요"}
      footer={
        !verdict && (
          <button
            type="button"
            className="game-btn primary"
            disabled={isMc ? !selected : !typed.trim()}
            onClick={check}
          >
            확인
          </button>
        )
      }
    >
      <div className="game-prompt-row">
        <SpeakerButton tts={tts} text={question.prompt} size="small" />
        <p className="game-sentence">{question.prompt}</p>
      </div>
      {isMc ? (
        <div className="game-options">
          {(question.options ?? []).map((opt) => (
            <button
              type="button"
              key={opt}
              className={selected === opt ? "game-option selected" : "game-option"}
              onClick={() => {
                playTap()
                setSelected(opt)
              }}
            >
              {opt}
            </button>
          ))}
        </div>
      ) : (
        <input
          className="game-type-input single"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder="정답 입력..."
          onKeyDown={(e) => {
            if (e.key === "Enter" && typed.trim()) check()
          }}
        />
      )}
      {verdict && (
        <FeedbackSheet
          status={verdict}
          title={verdict === "correct" ? praiseText() : consoleText()}
          detail={verdict === "wrong" ? `정답: ${question.answer}` : question.explanation}
          onAction={() => onResult(verdict === "correct")}
        />
      )}
    </ExerciseShell>
  )
}

// --- Grammar intro ---------------------------------------------------------------

export function GrammarIntroCard({
  pattern,
  tts,
  onResult,
}: {
  pattern: GrammarPattern
  tts: TtsHandle
  onResult: (firstTry: boolean) => void
}) {
  return (
    <ExerciseShell
      instruction="오늘의 문법 패턴"
      footer={
        <button type="button" className="game-btn primary" onClick={() => onResult(true)}>
          알겠어요!
        </button>
      }
    >
      <div className="game-vocab-card">
        <span className="game-vocab-word small">{pattern.title}</span>
        <p className="game-vocab-meaning">{pattern.explanation}</p>
        {pattern.examples.map((ex) => (
          <div className="game-prompt-row example" key={ex}>
            <SpeakerButton tts={tts} text={ex} size="small" />
            <p className="game-vocab-example">{ex}</p>
          </div>
        ))}
      </div>
    </ExerciseShell>
  )
}

// --- Speaking mission (coach chat) -------------------------------------------------

export function MissionChatCard({
  mission,
  targetWords,
  onSendSpeaking,
  onResult,
}: {
  mission: string
  targetWords: string[]
  onSendSpeaking: (
    messages: { role: "user" | "assistant"; content: string }[],
    mission: string,
    targetWords: string[],
  ) => Promise<string>
  onResult: (firstTry: boolean) => void
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [draft, setDraft] = useState("")
  const [sending, setSending] = useState(false)
  const [failed, setFailed] = useState(false)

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
      setFailed(false)
    } catch {
      setFailed(true)
    } finally {
      setSending(false)
    }
  }

  return (
    <ExerciseShell
      instruction="오늘의 말하기 미션"
      footer={
        <button
          type="button"
          className="game-btn primary"
          onClick={() => onResult(messages.length > 0)}
        >
          {messages.length > 0 ? "미션 완료!" : "건너뛰기"}
        </button>
      }
    >
      <div className="game-mission-card">
        <p className="game-sentence">{mission}</p>
        {targetWords.length > 0 && (
          <div className="game-target-words">
            {targetWords.map((w) => (
              <span key={w} className="game-chip static">
                {w}
              </span>
            ))}
          </div>
        )}
      </div>
      <div className="chat-window session-chat game">
        {messages.length === 0 && (
          <p className="empty-hint">목표 언어로 먼저 말을 걸어보세요. 코치가 이어갑니다.</p>
        )}
        {messages.map((msg, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: timestamps can collide
          <div key={`${msg.createdAt}-${i}`} className={`chat-bubble ${msg.role}`}>
            {msg.content}
          </div>
        ))}
        {sending && <div className="chat-bubble assistant">코치가 답변 중...</div>}
        {failed && (
          <p className="empty-hint">전송에 실패했어요. 다시 시도하거나 미션을 마쳐도 좋아요.</p>
        )}
      </div>
      <div className="chat-input game">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="목표 언어로 입력..."
          onKeyDown={(e) => {
            if (e.key === "Enter") void send()
          }}
        />
        <button
          type="button"
          className="game-btn primary tight"
          onClick={() => void send()}
          disabled={sending}
        >
          전송
        </button>
      </div>
    </ExerciseShell>
  )
}
