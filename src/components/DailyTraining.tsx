import { useState } from "react"
import { localDateKey } from "../lib/date"
import { useAsyncAction } from "../lib/useAsyncAction"
import type { AppData, DailyLog } from "../types"
import { GeneratedPanel } from "./GeneratedPanel"

export function DailyTraining({
  data,
  generateDailyPlan,
  logToday,
}: {
  data: AppData
  generateDailyPlan: () => Promise<void>
  logToday: (partial: Omit<DailyLog, "date">) => void
}) {
  const { run, loading, error } = useAsyncAction(generateDailyPlan)
  const today = localDateKey()
  const existing = data.dailyLogs.find((l) => l.date === today)

  const [speakingMinutes, setSpeakingMinutes] = useState(existing?.speakingMinutes ?? 0)
  const [listeningMinutes, setListeningMinutes] = useState(existing?.listeningMinutes ?? 0)
  const [vocabReviewed, setVocabReviewed] = useState(existing?.vocabReviewed ?? 0)
  const [vocabNew, setVocabNew] = useState(existing?.vocabNew ?? 0)
  const [pronunciationScore, setPronunciationScore] = useState(existing?.pronunciationScore ?? 3)
  const [confidenceRating, setConfidenceRating] = useState(existing?.confidenceRating ?? 3)
  const [notes, setNotes] = useState(existing?.notes ?? "")

  function handleSave() {
    logToday({
      speakingMinutes,
      listeningMinutes,
      vocabReviewed,
      vocabNew,
      pronunciationScore,
      confidenceRating,
      notes,
    })
  }

  return (
    <div className="screen">
      <h1>오늘의 고강도 훈련</h1>
      <p className="subtitle">
        말하기, 쉐도잉, 듣기, 어휘, 문장 만들기, 실전 대화를 시간대별로 구성한 오늘의 계획입니다.
      </p>
      <GeneratedPanel
        doc={data.dailyPlanDoc}
        loading={loading}
        error={error}
        onGenerate={run}
        generateLabel="오늘의 훈련 계획 생성"
        emptyHint="버튼을 눌러 오늘의 시간대별 훈련 계획을 생성하세요."
      />

      <div className="log-card">
        <h2>오늘 학습 기록</h2>
        <div className="log-grid">
          <label>
            말하기(분)
            <input
              type="number"
              min={0}
              value={speakingMinutes}
              onChange={(e) => setSpeakingMinutes(Number(e.target.value))}
            />
          </label>
          <label>
            듣기(분)
            <input
              type="number"
              min={0}
              value={listeningMinutes}
              onChange={(e) => setListeningMinutes(Number(e.target.value))}
            />
          </label>
          <label>
            복습 단어 수
            <input
              type="number"
              min={0}
              value={vocabReviewed}
              onChange={(e) => setVocabReviewed(Number(e.target.value))}
            />
          </label>
          <label>
            신규 단어 수
            <input
              type="number"
              min={0}
              value={vocabNew}
              onChange={(e) => setVocabNew(Number(e.target.value))}
            />
          </label>
          <label>
            발음 자가 평가 (1-5)
            <input
              type="number"
              min={1}
              max={5}
              value={pronunciationScore}
              onChange={(e) => setPronunciationScore(Number(e.target.value))}
            />
          </label>
          <label>
            회화 자신감 (1-5)
            <input
              type="number"
              min={1}
              max={5}
              value={confidenceRating}
              onChange={(e) => setConfidenceRating(Number(e.target.value))}
            />
          </label>
        </div>
        <label className="notes-field">
          메모
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} />
        </label>
        <button type="button" onClick={handleSave}>
          오늘 기록 저장
        </button>
      </div>
    </div>
  )
}
