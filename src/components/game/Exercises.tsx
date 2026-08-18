import { type ReactNode, useMemo, useState } from "react"
import type { Pattern } from "../../data/patterns"
import { type BankToken, buildWordBank, checkWordBank } from "../../lib/exercise"
import { splitPatternExample } from "../../lib/patternHighlight"
import { playTap } from "../../lib/sfx"
import type { QuizQuestion } from "../../types"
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

// --- Pattern intro (v6 curriculum) ------------------------------------------------

export function PatternIntroCard({
  pattern,
  tts,
  onResult,
}: {
  pattern: Pattern
  tts: TtsHandle
  onResult: (firstTry: boolean) => void
}) {
  return (
    <ExerciseShell
      instruction="오늘의 패턴 · 제목을 세 번 소리 내어 읽어 보세요"
      footer={
        <button type="button" className="game-btn primary" onClick={() => onResult(true)}>
          알겠어요!
        </button>
      }
    >
      <div className="game-vocab-card">
        <div className="game-prompt-row">
          <SpeakerButton tts={tts} text={pattern.title} size="small" />
          <span className="game-vocab-word small">{pattern.title}</span>
        </div>
        <p className="game-vocab-meaning">{pattern.meaning}</p>
        <div className="game-pattern-examples">
          {pattern.examples.map((ex) => {
            const split = splitPatternExample(pattern.title, ex.en)
            return (
              <div className="game-pattern-example" key={ex.en}>
                <div className="game-prompt-row example">
                  <SpeakerButton tts={tts} text={ex.en} size="small" />
                  <p className="game-vocab-example">
                    {split ? (
                      <>
                        <span className="game-pattern-core">{split.core}</span>
                        <span className="game-pattern-var">{split.change}</span>
                      </>
                    ) : (
                      ex.en
                    )}
                  </p>
                </div>
                <p className="game-pattern-ko">{ex.ko}</p>
              </div>
            )
          })}
        </div>
      </div>
    </ExerciseShell>
  )
}

// --- Pattern speak-aloud (production: listen, repeat, self-rate) --------------------

/**
 * Speak-aloud card: shows a random example with its Korean meaning hidden
 * behind a toggle. Auto-plays the sentence once on mount, then the learner
 * says it aloud and self-rates (no STT in the app, so self-report is the
 * honest graded signal). Production-kind: rewards XP without polluting the
 * judged-accuracy stats.
 */
export function PatternSpeakCard({
  pattern,
  sentence,
  translation,
  tts,
  onResult,
}: {
  pattern: Pattern
  sentence: string
  translation: string
  tts: TtsHandle
  onResult: (firstTry: boolean) => void
}) {
  const [revealed, setRevealed] = useState(false)
  useAutoSpeak(tts, sentence, true)

  return (
    <ExerciseShell
      instruction="예문을 듣고 소리 내어 말해 보세요"
      footer={
        <div className="game-speak-actions">
          <button type="button" className="game-btn" onClick={() => onResult(false)}>
            다시 연습할게요
          </button>
          <button type="button" className="game-btn primary" onClick={() => onResult(true)}>
            잘 말했어요
          </button>
        </div>
      }
    >
      <div className="game-vocab-card">
        <div className="game-prompt-row">
          <SpeakerButton tts={tts} text={pattern.title} size="small" />
          <span className="game-vocab-word small">{pattern.title}</span>
        </div>
        <p className="game-vocab-meaning">{pattern.meaning}</p>
        <div className="game-prompt-row example">
          <SpeakerButton tts={tts} text={sentence} size="small" />
          <p className="game-sentence">{sentence}</p>
        </div>
        {revealed ? (
          <>
            <p className="game-pattern-ko">{translation}</p>
            <button
              type="button"
              className="game-btn tight"
              onClick={() => {
                playTap()
                setRevealed(false)
              }}
            >
              뜻 가리기
            </button>
          </>
        ) : (
          <button
            type="button"
            className="game-btn tight"
            onClick={() => {
              playTap()
              setRevealed(true)
            }}
          >
            👁️ 뜻 보기
          </button>
        )}
      </div>
    </ExerciseShell>
  )
}

// --- Pattern create (production: write your own sentences) ----------------------------

export function PatternCreateCard({
  pattern,
  model,
  tts,
  onResult,
}: {
  pattern: Pattern
  model: string
  tts: TtsHandle
  onResult: (firstTry: boolean) => void
}) {
  const [first, setFirst] = useState("")
  const [second, setSecond] = useState("")
  const [checked, setChecked] = useState(false)

  // MD method: "내 상황에 맞는 문장 두 개를 직접 만듭니다" — two genuine
  // (multi-word) sentences, not one.
  const tokenCount = (t: string) => t.trim().split(/\s+/).filter(Boolean).length
  const validFirst = tokenCount(first) >= 2
  const validSecond = tokenCount(second) >= 2

  return (
    <ExerciseShell
      instruction="이 패턴으로 내 상황에 맞는 문장 두 개를 만들어 보세요"
      footer={
        !checked && (
          <button
            type="button"
            className="game-btn primary"
            disabled={!first.trim() || !second.trim()}
            onClick={() => setChecked(true)}
          >
            확인
          </button>
        )
      }
    >
      <div className="game-vocab-card">
        <div className="game-prompt-row">
          <SpeakerButton tts={tts} text={pattern.title} size="small" />
          <span className="game-vocab-word small">{pattern.title}</span>
        </div>
        <p className="game-vocab-meaning">{pattern.meaning}</p>
      </div>
      <div className="game-create-two">
        <div className="game-create-field">
          <label className="game-create-label" htmlFor="create-first">
            문장 1
          </label>
          <textarea
            id="create-first"
            className="game-create-input"
            value={first}
            onChange={(e) => setFirst(e.target.value)}
            placeholder={`${pattern.title} 계속해서 완성해 보세요`}
            rows={2}
          />
        </div>
        <div className="game-create-field">
          <label className="game-create-label" htmlFor="create-second">
            문장 2
          </label>
          <textarea
            id="create-second"
            className="game-create-input"
            value={second}
            onChange={(e) => setSecond(e.target.value)}
            placeholder="또 다른 내 상황으로 한 문장 더"
            rows={2}
          />
        </div>
      </div>
      {(first.trim() || second.trim()) && !checked && (
        <div className="game-speaker-row">
          <button
            type="button"
            className="game-btn"
            onClick={() => {
              playTap()
              void tts.play(
                [first, second]
                  .filter((t) => t.trim())
                  .map((t) => t.trim())
                  .join(" "),
              )
            }}
          >
            🔊 내 문장 듣기
          </button>
        </div>
      )}
      {checked && (
        <FeedbackSheet
          status={validFirst && validSecond ? "correct" : "wrong"}
          title={
            validFirst && validSecond ? praiseText() : "두 문장 모두 2단어 이상으로 완성해 보세요"
          }
          detail={`모범 예문: ${model}`}
          onAction={() => onResult(validFirst && validSecond)}
        />
      )}
    </ExerciseShell>
  )
}

// --- Pattern dialogue combine (production: string learned patterns together) ----------

const SPEAKER_LABEL: Record<"A" | "B", string> = { A: "나", B: "상대" }

/**
 * One turn of the combined mini-dialogue: the learner rebuilds a sentence that
 * uses a *different* learned pattern, in the middle of a conversation. The
 * speaker bubble ("나"/"상대") and the pattern chip show which frame to apply;
 * the word bank (with distractor chips from the other turns) is assembled
 * exactly like a normal word-bank card. Judged-kind: feeds accuracy/XP.
 */
export function PatternDialogueCard({
  speaker,
  patternNum,
  patternTitle,
  sentence,
  translation,
  distractors,
  tts,
  onResult,
}: {
  speaker: "A" | "B"
  patternNum: number
  patternTitle: string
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
      instruction="대화 흐름에 맞게 배운 패턴으로 문장을 조립하세요"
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
      <div className="game-dialogue-turn">
        <span className="game-speaker-bubble">{SPEAKER_LABEL[speaker]}</span>
        <div className="game-dialogue-body">
          <span className="game-pattern-chip">
            패턴 {patternNum} · {patternTitle}
          </span>
          <div className="game-prompt-row">
            <SpeakerButton tts={tts} text={sentence} size="small" />
            <p className="game-translation">{translation}</p>
          </div>
        </div>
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

/**
 * Recap card after all turns: the finished dialogue as a script to read aloud
 * (each turn with its pattern chip and TTS). Intro-kind — rewards XP but is
 * not judged, so it never pollutes the accuracy stats.
 */
export function PatternDialogueRecapCard({
  turns,
  tts,
  onResult,
}: {
  turns: {
    speaker: "A" | "B"
    patternNum: number
    patternTitle: string
    sentence: string
    translation: string
  }[]
  tts: TtsHandle
  onResult: (firstTry: boolean) => void
}) {
  return (
    <ExerciseShell
      instruction="완성된 대화를 소리 내어 읽어 보세요"
      footer={
        <button type="button" className="game-btn primary" onClick={() => onResult(true)}>
          대화 완성!
        </button>
      }
    >
      <div className="game-dialogue-script">
        {turns.map((turn) => (
          <div className="game-dialogue-line" key={turn.sentence}>
            <span className="game-speaker-bubble">{SPEAKER_LABEL[turn.speaker]}</span>
            <div className="game-dialogue-body">
              <span className="game-pattern-chip">
                패턴 {turn.patternNum} · {turn.patternTitle}
              </span>
              <div className="game-prompt-row">
                <SpeakerButton tts={tts} text={turn.sentence} size="small" />
                <p className="game-sentence">{turn.sentence}</p>
              </div>
              <p className="game-pattern-ko">{turn.translation}</p>
            </div>
          </div>
        ))}
      </div>
    </ExerciseShell>
  )
}
