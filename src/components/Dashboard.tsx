import { useMemo } from "react"
import { localDateKey } from "../lib/date"
import { dueWords, newWordsQueue } from "../lib/srs"
import type { AppData } from "../types"
import { LEVEL_LABELS } from "../types"
import { MarkdownView } from "./MarkdownView"
import type { ViewKey } from "./Sidebar"

export function Dashboard({
  data,
  onNavigate,
}: {
  data: AppData
  onNavigate: (view: ViewKey) => void
}) {
  const profile = data.profile
  const due = useMemo(() => dueWords(data.vocab, 999).length, [data.vocab])
  const fresh = useMemo(() => newWordsQueue(data.vocab, 999).length, [data.vocab])
  const streak = useMemo(() => {
    let count = 0
    const dates = new Set(data.dailyLogs.map((l) => l.date))
    const cursor = new Date()
    while (dates.has(localDateKey(cursor))) {
      count += 1
      cursor.setDate(cursor.getDate() - 1)
    }
    return count
  }, [data.dailyLogs])

  if (!profile) return null

  return (
    <div className="screen">
      <h1>안녕하세요! 오늘도 {profile.targetLanguage} 학습을 시작해볼까요?</h1>
      <p className="subtitle">
        {LEVEL_LABELS[profile.currentLevel]} · 하루 목표 {profile.dailyMinutes}분 · 목표:{" "}
        {profile.goal}
      </p>

      <div className="stat-grid">
        <div className="stat-card">
          <span className="stat-value">{streak}</span>
          <span className="stat-label">연속 학습일 (streak)</span>
        </div>
        <div className="stat-card">
          <span className="stat-value">{due}</span>
          <span className="stat-label">복습 대기 단어</span>
        </div>
        <div className="stat-card">
          <span className="stat-value">{fresh}</span>
          <span className="stat-label">새 단어 대기</span>
        </div>
        <div className="stat-card">
          <span className="stat-value">{data.vocab.length}</span>
          <span className="stat-label">누적 학습 단어</span>
        </div>
      </div>

      <div className="quick-nav">
        <button type="button" onClick={() => onNavigate("daily")}>
          오늘의 훈련 시작하기
        </button>
        <button type="button" onClick={() => onNavigate("vocab")}>
          단어 복습하기
        </button>
        <button type="button" onClick={() => onNavigate("speaking")}>
          회화 연습하기
        </button>
      </div>

      {data.curriculum ? (
        <div className="curriculum-preview">
          <h2>{profile.durationMonths}개월 학습 시스템</h2>
          <MarkdownView text={data.curriculum.content} />
        </div>
      ) : (
        <div className="empty-hint">
          아직 {profile.durationMonths}개월 커리큘럼이 없습니다.{" "}
          <button type="button" onClick={() => onNavigate("settings")}>
            설정
          </button>
          에서 API 키를 등록한 뒤, 아래에서 생성해보세요.
        </div>
      )}
    </div>
  )
}
