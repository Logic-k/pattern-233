import { useMemo, useState } from "react"
import { useAsyncAction } from "../lib/useAsyncAction"
import type { AppData } from "../types"
import { QuizPlayer } from "./QuizPlayer"

export function Grammar({
  data,
  generateGrammar,
}: {
  data: AppData
  generateGrammar: () => Promise<void>
}) {
  const { run, loading, error } = useAsyncAction(generateGrammar)
  const [quizSeed, setQuizSeed] = useState(0)

  const allExercises = useMemo(
    () => data.grammarSet?.patterns.flatMap((p) => p.exercises) ?? [],
    [data.grammarSet],
  )

  return (
    <div className="screen">
      <h1>실전 문법 마스터</h1>
      <p className="subtitle">
        이론보다 실전에서 바로 쓰는 핵심 패턴 8가지를 퀴즈로 직접 풀어봅니다 (한 번 생성하면 계속
        무료로 반복 연습 가능).
      </p>

      <div className="generated-panel-actions">
        <button type="button" onClick={run} disabled={loading}>
          {loading ? "생성 중..." : "핵심 문법 패턴 (재)생성"}
        </button>
        {data.grammarSet && (
          <span className="generated-at">
            마지막 생성: {new Date(data.grammarSet.generatedAt).toLocaleString("ko-KR")}
          </span>
        )}
      </div>
      {error && <div className="error-banner">{error}</div>}

      {!data.grammarSet && !loading && (
        <p className="empty-hint">버튼을 눌러 실전 회화에 바로 쓰는 문법 패턴 퀴즈를 생성하세요.</p>
      )}

      {data.grammarSet && (
        <>
          <div className="pattern-list">
            {data.grammarSet.patterns.map((pattern, index) => (
              <div key={pattern.id} className="pattern-card">
                <h3>
                  {index + 1}. {pattern.title}
                </h3>
                <p>{pattern.explanation}</p>
                <ul className="md-list">
                  {pattern.examples.map((example) => (
                    <li key={example}>{example}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <div className="quiz-panel">
            <h2>종합 연습 퀴즈</h2>
            <QuizPlayer
              key={quizSeed}
              questions={allExercises}
              onRestart={() => setQuizSeed((s) => s + 1)}
            />
          </div>
        </>
      )}
    </div>
  )
}
