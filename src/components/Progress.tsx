import { useMemo } from "react"
import { localDateKey } from "../lib/date"
import { xpFromCounts } from "../lib/exercise"
import { boxDistribution, patternStats } from "../lib/pattern"
import type { AppData } from "../types"

const BOX_LABELS = ["Lv.0", "Lv.1", "Lv.2", "Lv.3", "Lv.4", "Lv.5"]

export function ProgressScreen({ data }: { data: AppData }) {
  const stats = useMemo(() => patternStats(data.patternStates), [data.patternStates])
  const boxes = useMemo(() => boxDistribution(data.patternStates), [data.patternStates])
  const maxBox = useMemo(() => Math.max(1, ...boxes), [boxes])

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

  const totals = useMemo(() => {
    let exercises = 0
    let firstTry = 0
    let xp = 0
    for (const s of Object.values(data.sessions)) {
      for (const l of s.stepLogs) {
        exercises += l.meta?.exercises ?? 0
        firstTry += l.meta?.firstTry ?? 0
        xp += l.meta?.xp ?? xpFromCounts(l.meta?.exercises ?? 0, l.meta?.firstTry ?? 0)
      }
    }
    const avgConfidence =
      data.dailyLogs.length > 0
        ? (
            data.dailyLogs.reduce((sum, log) => sum + log.confidenceRating, 0) /
            data.dailyLogs.length
          ).toFixed(1)
        : "-"
    return { exercises, firstTry, xp, avgConfidence }
  }, [data.sessions, data.dailyLogs])

  const accuracy =
    totals.exercises > 0 ? Math.round((totals.firstTry / totals.exercises) * 100) : null

  return (
    <div className="screen">
      <h1>학습 진도</h1>
      <p className="subtitle">패턴 습득과 학습 기록을 결정적 데이터로 추적합니다.</p>

      <div className="stat-grid">
        <div className={streak > 0 ? "stat-card streak lit" : "stat-card streak"}>
          <span className="stat-value">🔥 {streak}</span>
          <span className="stat-label">연속 학습일</span>
        </div>
        <div className="stat-card xp">
          <span className="stat-value">⚡ {totals.xp}</span>
          <span className="stat-label">누적 XP</span>
        </div>
        <div className="stat-card">
          <span className="stat-value">{accuracy !== null ? `${accuracy}%` : "-"}</span>
          <span className="stat-label">첫 시도 정답률</span>
        </div>
        <div className="stat-card">
          <span className="stat-value">{totals.avgConfidence}</span>
          <span className="stat-label">평균 자신감(5점)</span>
        </div>
      </div>

      <div className="progress-section">
        <h2>패턴 박스 분포 (Leitner)</h2>
        <p className="subtitle">
          도입 {stats.introduced} · 학습 중 {stats.learning} · 숙달 {stats.mastered} · 복습 대기{" "}
          {stats.due}
        </p>
        <div className="box-bars">
          {boxes.map((count, i) => (
            <div key={BOX_LABELS[i] ?? i} className="box-bar-row">
              <span className="box-bar-label">{BOX_LABELS[i] ?? i}</span>
              <div className="box-bar-track">
                <div
                  className={count > 0 ? "box-bar-fill" : "box-bar-fill zero"}
                  style={{ width: `${Math.round((count / maxBox) * 100)}%` }}
                />
              </div>
              <span className="box-bar-count">{count}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="progress-section">
        <h2>일일 기록</h2>
        <table className="log-table">
          <thead>
            <tr>
              <th>날짜</th>
              <th>새 패턴</th>
              <th>복습</th>
              <th>말하기(분)</th>
              <th>발음</th>
              <th>자신감</th>
            </tr>
          </thead>
          <tbody>
            {data.dailyLogs.length === 0 && (
              <tr>
                <td colSpan={6} className="table-empty">
                  아직 완료한 세션이 없습니다.
                </td>
              </tr>
            )}
            {data.dailyLogs
              .slice()
              .reverse()
              .map((log) => (
                <tr key={log.date}>
                  <td>{log.date}</td>
                  <td>{log.patternsIntroduced ?? 0}</td>
                  <td>{log.patternsReviewed ?? 0}</td>
                  <td>{log.speakingMinutes}분</td>
                  <td>{log.pronunciationScore}</td>
                  <td>{log.confidenceRating}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
