import { useState } from "react"
import type { QuizQuestion } from "../types"

export interface QuizResult {
  correct: number
  total: number
}

export function QuizPlayer({
  questions,
  onRestart,
  onComplete,
}: {
  questions: QuizQuestion[]
  onRestart?: () => void
  /** Fired once when the learner finishes the last question (summary shown). */
  onComplete?: (result: QuizResult) => void
}) {
  const [index, setIndex] = useState(0)
  const [answered, setAnswered] = useState(false)
  const [selected, setSelected] = useState("")
  const [correctCount, setCorrectCount] = useState(0)
  const [completed, setCompleted] = useState(false)

  const question = questions[index]

  function isCorrect(value: string): boolean {
    if (!question) return false
    return value.trim().toLowerCase() === question.answer.trim().toLowerCase()
  }

  function handleAnswer(value: string) {
    if (answered) return
    setSelected(value)
    setAnswered(true)
    if (isCorrect(value)) setCorrectCount((c) => c + 1)
  }

  function handleNext() {
    const nextIndex = index + 1
    if (nextIndex >= questions.length) {
      if (!completed) {
        setCompleted(true)
        onComplete?.({ correct: correctCount, total: questions.length })
      }
      setIndex(nextIndex)
      return
    }
    setAnswered(false)
    setSelected("")
    setIndex(nextIndex)
  }

  function handleRestart() {
    setIndex(0)
    setAnswered(false)
    setSelected("")
    setCorrectCount(0)
    setCompleted(false)
    onRestart?.()
  }

  if (questions.length === 0) {
    return <p className="empty-hint">아직 퀴즈로 만들 콘텐츠가 없습니다.</p>
  }

  if (!question) {
    return (
      <div className="quiz-summary">
        <p className="quiz-score">
          {correctCount} / {questions.length} 정답
        </p>
        {onRestart && (
          <button type="button" onClick={handleRestart}>
            다시 풀기
          </button>
        )}
      </div>
    )
  }

  return (
    <div className="quiz-player">
      <div className="quiz-progress">
        {index + 1} / {questions.length}
      </div>
      <p className="quiz-prompt">{question.prompt}</p>

      {question.type === "multiple-choice" && question.options ? (
        <div className="quiz-options">
          {question.options.map((option) => {
            let className = "quiz-option"
            if (answered) {
              if (option === question.answer) className += " correct"
              else if (option === selected) className += " incorrect"
            }
            return (
              <button
                key={option}
                type="button"
                className={className}
                onClick={() => handleAnswer(option)}
                disabled={answered}
              >
                {option}
              </button>
            )
          })}
        </div>
      ) : (
        <FillBlankInput answered={answered} onSubmit={handleAnswer} />
      )}

      {answered && (
        <div className={isCorrect(selected) ? "quiz-feedback correct" : "quiz-feedback incorrect"}>
          <p>{isCorrect(selected) ? "정답입니다!" : `오답입니다. 정답: ${question.answer}`}</p>
          {question.explanation && <p className="quiz-explanation">{question.explanation}</p>}
        </div>
      )}

      {answered && (
        <button type="button" onClick={handleNext}>
          {index + 1 >= questions.length ? "결과 보기" : "다음"}
        </button>
      )}
    </div>
  )
}

function FillBlankInput({
  answered,
  onSubmit,
}: {
  answered: boolean
  onSubmit: (value: string) => void
}) {
  const [value, setValue] = useState("")

  return (
    <div className="quiz-fill-blank">
      <input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        disabled={answered}
        placeholder="빈칸에 들어갈 답을 입력하세요"
      />
      <button type="button" onClick={() => onSubmit(value)} disabled={answered || !value.trim()}>
        확인
      </button>
    </div>
  )
}
