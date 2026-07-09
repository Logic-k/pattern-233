import { useMemo } from "react"
import { localDateKey } from "../lib/date"
import { xpFromCounts } from "../lib/exercise"
import { sessionBudgetFor, weekPlanFor } from "../lib/session"
import { dueWords, newWordsQueue } from "../lib/srs"
import type { AppData, DailySession } from "../types"
import { LEVEL_LABELS } from "../types"
import { MarkdownView } from "./MarkdownView"
import type { ViewKey } from "./Sidebar"

export function Dashboard({
  data,
  onNavigate,
  automationRunning,
  automationError,
}: {
  data: AppData
  onNavigate: (view: ViewKey) => void
  automationRunning?: boolean
  automationError?: string | null
}) {
  const profile = data.profile
  const due = useMemo(() => dueWords(data.vocab, 999).length, [data.vocab])
  const fresh = useMemo(() => newWordsQueue(data.vocab, 999).length, [data.vocab])
  const today = localDateKey()
  const todaySession: DailySession | undefined = data.sessions[today]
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
            (n, l) => n + xpFromCounts(l.meta?.exercises ?? 0, l.meta?.firstTry ?? 0),
            0,
          ),
        0,
      ),
    [data.sessions],
  )

  const weekPlan = useMemo(() => {
    if (!todaySession) return null
    return weekPlanFor(data.curriculum?.structured, todaySession.curriculumWeek)
  }, [data.curriculum?.structured, todaySession])

  const budget = useMemo(
    () => sessionBudgetFor(profile?.dailyMinutes ?? 10),
    [profile?.dailyMinutes],
  )

  if (!profile) return null

  const sessionCta = (() => {
    if (!todaySession) {
      return {
        label: automationRunning ? "세션 준비 중..." : "오늘 세션 준비 · 시작",
        disabled: !!automationRunning,
      }
    }
    if (todaySession.status === "done") {
      return { label: "오늘 세션 완료 · 다시 보기", disabled: false }
    }
    if (todaySession.status === "in-progress") {
      return { label: "세션 이어하기", disabled: false }
    }
    return { label: "오늘 세션 시작", disabled: false }
  })()

  return (
    <div className="screen">
      <h1>안녕하세요! 오늘도 {profile.targetLanguage} 학습을 시작해볼까요?</h1>
      <p className="subtitle">
        {LEVEL_LABELS[profile.currentLevel]} · 하루 목표 {profile.dailyMinutes}분 · 목표:{" "}
        {profile.goal}
      </p>

      <div className="session-hub-card">
        <div className="session-hub-main">
          <h2>오늘의 세션</h2>
          {todaySession ? (
            <p className="subtitle">
              {todaySession.curriculumWeek}주차
              {weekPlan ? ` · ${weekPlan.theme}` : ""} · {todaySession.steps.length}단계
              {` · ${budget.label} (약 ${todaySession.estimatedMinutes ?? budget.minutes}분)`}
              {todaySession.degraded ? " · 간이(로컬) 세션" : ""} · 상태:{" "}
              {statusLabel(todaySession.status)}
            </p>
          ) : (
            <p className="subtitle">
              {automationRunning
                ? "백그라운드에서 오늘 세션을 생성하고 있습니다..."
                : `아직 오늘 세션이 없습니다. ${budget.label}으로 준비됩니다.`}
            </p>
          )}
          {automationError && <div className="error-banner">{automationError}</div>}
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
          <span className="stat-value">{due}</span>
          <span className="stat-label">복습 대기 단어</span>
        </div>
        <div className="stat-card">
          <span className="stat-value">{data.vocab.length}</span>
          <span className="stat-label">누적 학습 단어 (새 단어 {fresh})</span>
        </div>
      </div>

      <div className="quick-nav">
        <button type="button" onClick={() => onNavigate("daily")}>
          오늘의 훈련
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
          {data.curriculum.structured && (
            <p className="subtitle">
              구조화 주차 계획 {data.curriculum.structured.weeks.length}주 포함 · 세션 엔진이 자동
              연결합니다
            </p>
          )}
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

function statusLabel(status: DailySession["status"]): string {
  if (status === "ready") return "준비됨"
  if (status === "in-progress") return "진행 중"
  return "완료"
}

function stepKindLabel(kind: string): string {
  const map: Record<string, string> = {
    shadowing: "쉐도잉",
    "srs-review": "SRS 복습",
    "new-vocab": "새 단어",
    "grammar-quiz": "문법 퀴즈",
    listening: "듣기",
    "speaking-mission": "말하기 미션",
  }
  return map[kind] ?? kind
}
