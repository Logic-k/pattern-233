import { useMemo } from "react"
import { localDateKey } from "../lib/date"
import { xpFromCounts } from "../lib/exercise"
import { patternStats } from "../lib/pattern"
import { sessionBudgetFor } from "../lib/session"
import type { AppData } from "../types"
import { LEVEL_LABELS } from "../types"
import type { ViewKey } from "./Sidebar"

export function Dashboard({
  data,
  onNavigate,
}: {
  data: AppData
  onNavigate: (view: ViewKey) => void
}) {
  const profile = data.profile
  const today = localDateKey()
  const todaySession = data.sessions[today]

  const stats = useMemo(() => patternStats(data.patternStates), [data.patternStates])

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

  const totalXp = useMemo(
    () =>
      Object.values(data.sessions).reduce(
        (sum, s) =>
          sum +
          s.stepLogs.reduce(
            (n, l) =>
              n + (l.meta?.xp ?? xpFromCounts(l.meta?.exercises ?? 0, l.meta?.firstTry ?? 0)),
            0,
          ),
        0,
      ),
    [data.sessions],
  )

  const budget = useMemo(
    () => sessionBudgetFor(profile?.dailyMinutes ?? 10),
    [profile?.dailyMinutes],
  )

  if (!profile) return null

  const sessionCta = (() => {
    if (!todaySession) return { label: "오늘 세션 준비 · 시작", disabled: false }
    if (todaySession.status === "done")
      return { label: "오늘 세션 완료 · 다시 보기", disabled: false }
    if (todaySession.status === "in-progress") return { label: "세션 이어하기", disabled: false }
    return { label: "오늘 세션 시작", disabled: false }
  })()

  const remaining = Math.max(0, stats.total - stats.introduced)

  return (
    <div className="screen">
      <h1>안녕하세요! 오늘도 {profile.targetLanguage} 패턴을 익혀볼까요?</h1>
      <p className="subtitle">
        {LEVEL_LABELS[profile.currentLevel]} · 하루 목표 {profile.dailyMinutes}분 · {budget.label}
      </p>

      <div className="session-hub-card">
        <div className="session-hub-main">
          <h2>오늘의 세션</h2>
          {todaySession ? (
            <p className="subtitle">
              {todaySession.steps.length}단계 · 약 {todaySession.estimatedMinutes ?? budget.minutes}
              분 · 상태: {statusLabel(todaySession.status)}
            </p>
          ) : (
            <p className="subtitle">
              아직 오늘 세션이 없습니다. {budget.label}으로 새 패턴과 복습이 준비됩니다.
            </p>
          )}
          <button
            type="button"
            className="session-start-btn"
            disabled={sessionCta.disabled}
            onClick={() => onNavigate("daily")}
          >
            {sessionCta.label}
          </button>
        </div>
        {todaySession && (
          <ol className="session-step-list compact">
            {todaySession.steps.map((step, i) => (
              <li
                key={step.id}
                className={
                  todaySession.status === "done" || i < todaySession.currentStepIndex
                    ? "done"
                    : i === todaySession.currentStepIndex && todaySession.status === "in-progress"
                      ? "current"
                      : undefined
                }
              >
                {stepKindLabel(step.kind)}
              </li>
            ))}
          </ol>
        )}
      </div>

      <div className="stat-grid">
        <div className={streak > 0 ? "stat-card streak lit" : "stat-card streak"}>
          <span className="stat-value">🔥 {streak}</span>
          <span className="stat-label">연속 학습일</span>
        </div>
        <div className="stat-card xp">
          <span className="stat-value">⚡ {totalXp}</span>
          <span className="stat-label">누적 XP</span>
        </div>
        <div className="stat-card">
          <span className="stat-value">{stats.introduced}</span>
          <span className="stat-label">도입 패턴</span>
        </div>
        <div className="stat-card">
          <span className="stat-value">{stats.mastered}</span>
          <span className="stat-label">숙달 패턴</span>
        </div>
        <div className="stat-card">
          <span className="stat-value">{stats.due}</span>
          <span className="stat-label">복습 대기</span>
        </div>
      </div>

      {remaining > 0 && (
        <div className="empty-hint">
          아직 {remaining}개 패턴이 남았습니다. 하루 {profile.dailyMinutes}분이면{" "}
          {Math.ceil(remaining / patternQuota(profile.dailyMinutes))}일에 완주할 수 있어요.
        </div>
      )}

      <div className="quick-nav">
        <button type="button" onClick={() => onNavigate("daily")}>
          오늘의 훈련
        </button>
        <button type="button" onClick={() => onNavigate("patterns")}>
          패턴 찾아보기
        </button>
        <button type="button" onClick={() => onNavigate("progress")}>
          진행 통계
        </button>
      </div>
    </div>
  )
}

function patternQuota(dailyMinutes: number): number {
  if (dailyMinutes <= 5) return 2
  if (dailyMinutes <= 10) return 3
  if (dailyMinutes <= 20) return 4
  if (dailyMinutes <= 30) return 6
  return 8
}

function statusLabel(status: AppData["sessions"][string]["status"]): string {
  if (status === "ready") return "준비됨"
  if (status === "in-progress") return "진행 중"
  return "완료"
}

function stepKindLabel(kind: string): string {
  const map: Record<string, string> = {
    "new-patterns": "새 패턴",
    "pattern-review": "패턴 복습",
  }
  return map[kind] ?? kind
}
