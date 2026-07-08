import { useMemo, useState } from "react"
import { buildVocabQuiz } from "../lib/quiz"
import { dueWords, newWordsQueue } from "../lib/srs"
import { useAsyncAction } from "../lib/useAsyncAction"
import type { AppData } from "../types"
import { QuizPlayer } from "./QuizPlayer"

type Mode = "flashcard" | "quiz"

export function Vocabulary({
  data,
  generateVocabBatch,
  reviewWord,
}: {
  data: AppData
  generateVocabBatch: (count: number) => Promise<void>
  reviewWord: (wordId: string, remembered: boolean) => void
}) {
  const { run, loading, error } = useAsyncAction(() => generateVocabBatch(30))
  const [showAnswer, setShowAnswer] = useState(false)
  const [mode, setMode] = useState<Mode>("flashcard")
  const [quizSeed, setQuizSeed] = useState(0)

  const queue = useMemo(() => {
    const due = dueWords(data.vocab, 50)
    if (due.length > 0) return due
    return newWordsQueue(data.vocab, 50)
  }, [data.vocab])

  // biome-ignore lint/correctness/useExhaustiveDependencies: quizSeed forces a re-shuffle on "다시 풀기"
  const quizQuestions = useMemo(() => buildVocabQuiz(data.vocab, 10), [data.vocab, quizSeed])

  const current = queue[0]
  const mastered = data.vocab.filter((w) => w.box >= 3).length

  function handleAnswer(remembered: boolean) {
    if (!current) return
    reviewWord(current.id, remembered)
    setShowAnswer(false)
  }

  return (
    <div className="screen">
      <h1>핵심 어휘 초고속 습득</h1>
      <p className="subtitle">
        중요도 순으로 정렬된 핵심 단어를 간격 반복(SRS)과 즉석 퀴즈(무료·토큰 소모 없음)로
        학습합니다. 누적 {data.vocab.length}개 · 숙달 {mastered}개
      </p>

      <div className="generated-panel-actions">
        <button type="button" onClick={run} disabled={loading}>
          {loading ? "생성 중..." : "새 단어 30개 생성"}
        </button>
        <div className="mode-toggle">
          <button
            type="button"
            className={mode === "flashcard" ? "mode-tab active" : "mode-tab"}
            onClick={() => setMode("flashcard")}
          >
            플래시카드
          </button>
          <button
            type="button"
            className={mode === "quiz" ? "mode-tab active" : "mode-tab"}
            onClick={() => setMode("quiz")}
          >
            퀴즈
          </button>
        </div>
      </div>
      {error && <div className="error-banner">{error}</div>}

      {mode === "flashcard" &&
        (current ? (
          <div className="flashcard">
            <div className="flashcard-rank">#{current.rank}</div>
            <div className="flashcard-word">{current.word}</div>
            {showAnswer ? (
              <div className="flashcard-answer">
                <p className="flashcard-meaning">{current.meaning}</p>
                <p className="flashcard-example">{current.example}</p>
                <div className="flashcard-actions">
                  <button type="button" className="danger" onClick={() => handleAnswer(false)}>
                    기억 안 남
                  </button>
                  <button type="button" className="success" onClick={() => handleAnswer(true)}>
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
        ) : (
          <p className="empty-hint">
            복습할 단어가 없습니다. 위 버튼으로 새 단어를 생성하거나 나중에 다시 확인하세요.
          </p>
        ))}

      {mode === "quiz" && (
        <div className="quiz-panel">
          <QuizPlayer questions={quizQuestions} onRestart={() => setQuizSeed((s) => s + 1)} />
        </div>
      )}

      <div className="vocab-list">
        <h2>전체 단어 ({data.vocab.length})</h2>
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>단어</th>
              <th>뜻</th>
              <th>박스</th>
            </tr>
          </thead>
          <tbody>
            {data.vocab
              .slice()
              .sort((a, b) => a.rank - b.rank)
              .map((w) => (
                <tr key={w.id}>
                  <td>{w.rank}</td>
                  <td>{w.word}</td>
                  <td>{w.meaning}</td>
                  <td>{w.box}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
