import { useMemo } from "react"
import { useAsyncAction } from "../lib/useAsyncAction"
import type { AppData } from "../types"
import { MarkdownView } from "./MarkdownView"

export function ProgressScreen({
  data,
  generateProgressReport,
}: {
  data: AppData
  generateProgressReport: (period: "weekly" | "monthly") => Promise<void>
}) {
  const weekly = useAsyncAction(() => generateProgressReport("weekly"))
  const monthly = useAsyncAction(() => generateProgressReport("monthly"))

  const totals = useMemo(() => {
    const speaking = data.dailyLogs.reduce((sum, l) => sum + l.speakingMinutes, 0)
    const listening = data.dailyLogs.reduce((sum, l) => sum + l.listeningMinutes, 0)
    const mastered = data.vocab.filter((w) => w.box >= 3).length
    const avgConfidence =
      data.dailyLogs.length > 0
        ? (
            data.dailyLogs.reduce((sum, l) => sum + l.confidenceRating, 0) / data.dailyLogs.length
          ).toFixed(1)
        : "-"
    return { speaking, listening, mastered, avgConfidence }
  }, [data.dailyLogs, data.vocab])

  return (
    <div className="screen">
      <h1>학습 진도 관리</h1>
      <p className="subtitle">말하기 시간, 어휘 습득, 발음, 자신감을 데이터로 추적합니다.</p>

      <div className="stat-grid">
        <div className="stat-card">
          <span className="stat-value">{data.dailyLogs.length}</span>
          <span className="stat-label">기록된 학습일</span>
        </div>
        <div className="stat-card">
          <span className="stat-value">{totals.speaking}</span>
          <span className="stat-label">누적 말하기(분)</span>
        </div>
        <div className="stat-card">
          <span className="stat-value">{totals.listening}</span>
          <span className="stat-label">누적 듣기(분)</span>
        </div>
        <div className="stat-card">
          <span className="stat-value">{totals.mastered}</span>
          <span className="stat-label">숙달 단어</span>
        </div>
        <div className="stat-card">
          <span className="stat-value">{totals.avgConfidence}</span>
          <span className="stat-label">평균 자신감(5점)</span>
        </div>
      </div>

      <table className="log-table">
        <thead>
          <tr>
            <th>날짜</th>
            <th>말하기</th>
            <th>듣기</th>
            <th>복습</th>
            <th>신규</th>
            <th>발음</th>
            <th>자신감</th>
          </tr>
        </thead>
        <tbody>
          {data.dailyLogs
            .slice()
            .reverse()
            .map((log) => (
              <tr key={log.date}>
                <td>{log.date}</td>
                <td>{log.speakingMinutes}분</td>
                <td>{log.listeningMinutes}분</td>
                <td>{log.vocabReviewed}</td>
                <td>{log.vocabNew}</td>
                <td>{log.pronunciationScore}</td>
                <td>{log.confidenceRating}</td>
              </tr>
            ))}
        </tbody>
      </table>

      <div className="generated-panel-actions">
        <button type="button" onClick={weekly.run} disabled={weekly.loading}>
          {weekly.loading ? "생성 중..." : "주간 리포트 생성"}
        </button>
        <button type="button" onClick={monthly.run} disabled={monthly.loading}>
          {monthly.loading ? "생성 중..." : "월간 종합 리포트 생성"}
        </button>
      </div>
      {(weekly.error || monthly.error) && (
        <div className="error-banner">{weekly.error ?? monthly.error}</div>
      )}
      {data.progressReport && <MarkdownView text={data.progressReport.content} />}
    </div>
  )
}
