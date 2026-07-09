import { useAsyncAction } from "../lib/useAsyncAction"
import type { AppData, ImmersionPlan } from "../types"

export function Immersion({
  data,
  generateImmersion,
  toggleImmersionSlot,
}: {
  data: AppData
  generateImmersion: () => Promise<void>
  toggleImmersionSlot: (slotId: string) => void
}) {
  const { run, loading, error } = useAsyncAction(generateImmersion)
  const plan = data.immersionPlan

  return (
    <div className="screen">
      <h1>몰입형 언어 환경</h1>
      <p className="subtitle">
        요일·상황별 콘텐츠 슬롯과 미션을 카드로 실천합니다. 특정 채널 이름 대신 장르 기준으로
        추천합니다.
      </p>

      <div className="generated-panel-actions">
        <button type="button" onClick={run} disabled={loading}>
          {loading ? "생성 중..." : plan ? "몰입 루틴 다시 만들기" : "몰입 루틴 생성"}
        </button>
        {plan && (
          <span className="generated-at">
            마지막 생성: {new Date(plan.generatedAt).toLocaleString("ko-KR")}
          </span>
        )}
      </div>
      {error && <div className="error-banner">{error}</div>}

      {!plan && !loading && (
        <p className="empty-hint">
          버튼을 누르면 하루 시간에 맞는 요일별 몰입 슬롯·미션 카드가 만들어집니다.
        </p>
      )}

      {plan && <ImmersionPlanView plan={plan} onToggle={toggleImmersionSlot} />}
    </div>
  )
}

function ImmersionPlanView({
  plan,
  onToggle,
}: {
  plan: ImmersionPlan
  onToggle: (slotId: string) => void
}) {
  const doneCount = plan.slots.filter((s) => plan.completed[s.id]).length
  const totalMinutes = plan.slots.reduce((sum, s) => sum + s.minutes, 0)

  return (
    <div className="immersion-plan">
      <div className="immersion-hero">
        <h2>{plan.summary}</h2>
        <p className="subtitle">
          미션 완료 {doneCount}/{plan.slots.length} · 슬롯 합계 약 {totalMinutes}분/주
        </p>
        <div className="immersion-progress-track">
          <div
            className="immersion-progress-fill"
            style={{
              width: `${plan.slots.length ? (doneCount / plan.slots.length) * 100 : 0}%`,
            }}
          />
        </div>
      </div>

      {(plan.dailyHabits.length > 0 || plan.tips.length > 0) && (
        <div className="immersion-side-grid">
          {plan.dailyHabits.length > 0 && (
            <div className="immersion-side-card">
              <h3>매일 습관</h3>
              <ul className="md-list">
                {plan.dailyHabits.map((h) => (
                  <li key={h}>{h}</li>
                ))}
              </ul>
            </div>
          )}
          {plan.tips.length > 0 && (
            <div className="immersion-side-card">
              <h3>실천 팁</h3>
              <ul className="md-list">
                {plan.tips.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <h2 className="immersion-slots-title">주간 슬롯 · 미션</h2>
      <div className="immersion-slot-grid">
        {plan.slots.map((slot) => {
          const done = !!plan.completed[slot.id]
          return (
            <article key={slot.id} className={done ? "immersion-slot done" : "immersion-slot"}>
              <header className="immersion-slot-head">
                <span className="immersion-day">{slot.day}</span>
                <span className="immersion-time">{slot.timeSlot}</span>
                <span className="immersion-mins">{slot.minutes}분</span>
              </header>
              <div className="immersion-media">
                <span className="immersion-type">{slot.mediaType}</span>
                <span className="immersion-cat">{slot.category}</span>
              </div>
              <p className="immersion-mission">
                <strong>미션</strong> {slot.mission}
              </p>
              <p className="immersion-how">{slot.howTo}</p>
              <label className="checkbox-row immersion-check">
                <input type="checkbox" checked={done} onChange={() => onToggle(slot.id)} />
                {done ? "완료함" : "미션 완료 표시"}
              </label>
            </article>
          )
        })}
      </div>
    </div>
  )
}
