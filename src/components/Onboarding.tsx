import { type FormEvent, useState } from "react"
import {
  DEFAULT_DURATION_MONTHS,
  DURATION_OPTIONS,
  LEVEL_LABELS,
  type LearnerProfile,
  type ProficiencyLevel,
} from "../types"

const LEVELS = Object.keys(LEVEL_LABELS) as ProficiencyLevel[]

export function Onboarding({ onSubmit }: { onSubmit: (profile: LearnerProfile) => void }) {
  const [targetLanguage, setTargetLanguage] = useState("")
  const [nativeLanguage, setNativeLanguage] = useState("한국어")
  const [currentLevel, setCurrentLevel] = useState<ProficiencyLevel>("beginner")
  const [dailyMinutes, setDailyMinutes] = useState(60)
  const [durationMonths, setDurationMonths] = useState(DEFAULT_DURATION_MONTHS)
  const [goal, setGoal] = useState("")
  const [environment, setEnvironment] = useState("")
  const [interests, setInterests] = useState("")

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!targetLanguage.trim()) return
    onSubmit({
      targetLanguage: targetLanguage.trim(),
      nativeLanguage: nativeLanguage.trim() || "한국어",
      currentLevel,
      dailyMinutes,
      durationMonths,
      goal: goal.trim() || "일상 회화를 자연스럽게 하기",
      environment: environment.trim() || "특별한 제약 없음",
      interests: interests.trim() || "일반 대화",
      createdAt: new Date().toISOString(),
    })
  }

  return (
    <div className="onboarding">
      <h1>{durationMonths}개월 언어 마스터 설정</h1>
      <p className="subtitle">
        현재 실력, 학습 가능 시간, 목표, 환경을 알려주시면 AI가 맞춤 {durationMonths}개월 학습
        시스템을 설계합니다.
      </p>
      <form onSubmit={handleSubmit} className="onboarding-form">
        <label>
          목표 언어
          <input
            value={targetLanguage}
            onChange={(e) => setTargetLanguage(e.target.value)}
            placeholder="예: 일본어, 영어, 스페인어"
            required
          />
        </label>
        <label>
          모국어
          <input value={nativeLanguage} onChange={(e) => setNativeLanguage(e.target.value)} />
        </label>
        <label>
          현재 실력
          <select
            value={currentLevel}
            onChange={(e) => setCurrentLevel(e.target.value as ProficiencyLevel)}
          >
            {LEVELS.map((level) => (
              <option key={level} value={level}>
                {LEVEL_LABELS[level]}
              </option>
            ))}
          </select>
        </label>
        <label>
          하루 학습 가능 시간 (분)
          <input
            type="number"
            min={15}
            max={480}
            value={dailyMinutes}
            onChange={(e) => setDailyMinutes(Number(e.target.value))}
          />
        </label>
        <label>
          목표 학습 기간
          <select
            value={durationMonths}
            onChange={(e) => setDurationMonths(Number(e.target.value))}
          >
            {DURATION_OPTIONS.map((months) => (
              <option key={months} value={months}>
                {months}개월
              </option>
            ))}
          </select>
        </label>
        <label>
          학습 목표
          <input
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            placeholder="예: 3개월 뒤 여행 가서 자유롭게 대화하기"
          />
        </label>
        <label>
          학습 환경
          <input
            value={environment}
            onChange={(e) => setEnvironment(e.target.value)}
            placeholder="예: 출퇴근 시간 활용, 회사 근처 학원 없음"
          />
        </label>
        <label>
          관심사 / 흥미 분야
          <input
            value={interests}
            onChange={(e) => setInterests(e.target.value)}
            placeholder="예: 영화, 게임, 요리, 여행"
          />
        </label>
        <button type="submit">시작하기</button>
      </form>
    </div>
  )
}
