import { type FormEvent, useState } from "react"
import {
  DEFAULT_DURATION_MONTHS,
  DURATION_OPTIONS,
  type LearnerProfile,
  type ProficiencyLevel,
} from "../types"

const LANGUAGES = ["영어", "일본어", "중국어", "스페인어", "프랑스어", "독일어"] as const

const LEVEL_CHIPS: { value: ProficiencyLevel; label: string; hint: string }[] = [
  { value: "beginner", label: "입문", hint: "인사·알파벳 수준" },
  { value: "elementary", label: "초급", hint: "짧은 문장" },
  { value: "intermediate", label: "중급", hint: "일상 일부" },
  { value: "upper-intermediate", label: "중상급", hint: "대부분 대화" },
  { value: "advanced", label: "고급", hint: "원어민 수준" },
]

const MINUTE_CHIPS = [5, 10, 15, 30, 45, 60] as const

interface QuickPreset {
  id: string
  title: string
  subtitle: string
  targetLanguage: string
  currentLevel: ProficiencyLevel
  dailyMinutes: number
  durationMonths: number
  goal: string
  environment: string
  interests: string
}

const PRESETS: QuickPreset[] = [
  {
    id: "en-5min",
    title: "영어 · 5분",
    subtitle: "초미니 · 복습 위주 · 입문",
    targetLanguage: "영어",
    currentLevel: "beginner",
    dailyMinutes: 5,
    durationMonths: 3,
    goal: "매일 5분이라도 꾸준히 말하기 감각 유지",
    environment: "자투리 시간·침대 앞",
    interests: "일상 표현",
  },
  {
    id: "en-10min",
    title: "영어 · 10분",
    subtitle: "출퇴근 · 짧은 루틴 · 입문",
    targetLanguage: "영어",
    currentLevel: "beginner",
    dailyMinutes: 10,
    durationMonths: 3,
    goal: "짧은 시간으로 쉐도잉·단어 복습 습관 만들기",
    environment: "출퇴근·이동 중",
    interests: "여행, 일상",
  },
  {
    id: "ja-10min",
    title: "일본어 · 10분",
    subtitle: "짧은 루틴 · 입문",
    targetLanguage: "일본어",
    currentLevel: "beginner",
    dailyMinutes: 10,
    durationMonths: 3,
    goal: "매일 짧게 히라가나·기초 회화 감각 유지",
    environment: "출퇴근·이동 중",
    interests: "애니, 음식",
  },
  {
    id: "en-travel",
    title: "영어 · 여행 30분",
    subtitle: "3개월 · 표준 · 입문",
    targetLanguage: "영어",
    currentLevel: "beginner",
    dailyMinutes: 30,
    durationMonths: 3,
    goal: "여행에서 길 묻고 주문·간단한 대화하기",
    environment: "출퇴근·이동 중 짧은 학습",
    interests: "여행, 음식, 길찾기",
  },
  {
    id: "en-daily",
    title: "영어 · 일상 45분",
    subtitle: "3개월 · 집중 · 초급",
    targetLanguage: "영어",
    currentLevel: "elementary",
    dailyMinutes: 45,
    durationMonths: 3,
    goal: "일상 대화를 자연스럽게 이어가기",
    environment: "집·카페에서 집중 학습",
    interests: "영화, SNS, 일상 대화",
  },
  {
    id: "en-work",
    title: "영어 · 업무",
    subtitle: "6개월 · 하루 45분 · 중급",
    targetLanguage: "영어",
    currentLevel: "intermediate",
    dailyMinutes: 45,
    durationMonths: 6,
    goal: "회의·이메일·가벼운 비즈니스 대화",
    environment: "점심시간·퇴근 후 학습",
    interests: "업무, 발표, 미팅",
  },
]

function buildProfile(partial: {
  targetLanguage: string
  currentLevel: ProficiencyLevel
  dailyMinutes: number
  durationMonths?: number
  goal?: string
  environment?: string
  interests?: string
  nativeLanguage?: string
}): LearnerProfile {
  const lang = partial.targetLanguage.trim()
  return {
    targetLanguage: lang,
    nativeLanguage: partial.nativeLanguage?.trim() || "한국어",
    currentLevel: partial.currentLevel,
    dailyMinutes: partial.dailyMinutes,
    durationMonths: partial.durationMonths ?? DEFAULT_DURATION_MONTHS,
    goal: partial.goal?.trim() || `${lang} 일상 회화를 자연스럽게 하기`,
    environment: partial.environment?.trim() || "짧은 시간에 꾸준히",
    interests: partial.interests?.trim() || "일반 대화",
    createdAt: new Date().toISOString(),
  }
}

export function Onboarding({ onSubmit }: { onSubmit: (profile: LearnerProfile) => void }) {
  const [targetLanguage, setTargetLanguage] = useState("영어")
  const [customLanguage, setCustomLanguage] = useState("")
  const [useCustomLanguage, setUseCustomLanguage] = useState(false)
  const [currentLevel, setCurrentLevel] = useState<ProficiencyLevel>("beginner")
  const [dailyMinutes, setDailyMinutes] = useState(10)
  const [showMore, setShowMore] = useState(false)
  const [durationMonths, setDurationMonths] = useState(DEFAULT_DURATION_MONTHS)
  const [goal, setGoal] = useState("")
  const [environment, setEnvironment] = useState("")
  const [interests, setInterests] = useState("")

  const resolvedLanguage = useCustomLanguage ? customLanguage.trim() : targetLanguage.trim()

  function applyPreset(preset: QuickPreset) {
    onSubmit(
      buildProfile({
        targetLanguage: preset.targetLanguage,
        currentLevel: preset.currentLevel,
        dailyMinutes: preset.dailyMinutes,
        durationMonths: preset.durationMonths,
        goal: preset.goal,
        environment: preset.environment,
        interests: preset.interests,
      }),
    )
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!resolvedLanguage) return
    onSubmit(
      buildProfile({
        targetLanguage: resolvedLanguage,
        currentLevel,
        dailyMinutes,
        durationMonths,
        goal,
        environment,
        interests,
      }),
    )
  }

  return (
    <div className="onboarding">
      <h1>무엇을 배우시나요?</h1>
      <p className="subtitle">
        프리셋 한 번이면 바로 시작할 수 있습니다. 세부 설정은 나중에 설정에서 바꿀 수 있어요.
      </p>

      <section className="preset-section">
        <h2 className="onboarding-section-title">빠른 시작</h2>
        <div className="preset-grid">
          {PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className="preset-card"
              onClick={() => applyPreset(preset)}
            >
              <span className="preset-title">{preset.title}</span>
              <span className="preset-sub">{preset.subtitle}</span>
              <span className="preset-cta">이걸로 시작 →</span>
            </button>
          ))}
        </div>
      </section>

      <div className="onboarding-divider">
        <span>또는 직접 고르기</span>
      </div>

      <form onSubmit={handleSubmit} className="onboarding-form compact">
        <div className="field-block">
          <span className="field-label">목표 언어</span>
          <div className="chip-row">
            {LANGUAGES.map((lang) => (
              <button
                key={lang}
                type="button"
                className={!useCustomLanguage && targetLanguage === lang ? "chip active" : "chip"}
                onClick={() => {
                  setUseCustomLanguage(false)
                  setTargetLanguage(lang)
                }}
              >
                {lang}
              </button>
            ))}
            <button
              type="button"
              className={useCustomLanguage ? "chip active" : "chip"}
              onClick={() => setUseCustomLanguage(true)}
            >
              기타
            </button>
          </div>
          {useCustomLanguage && (
            <input
              className="chip-custom-input"
              value={customLanguage}
              onChange={(e) => setCustomLanguage(e.target.value)}
              placeholder="언어 이름 입력"
              required
              // biome-ignore lint/a11y/noAutofocus: only shown when user chooses custom
              autoFocus
            />
          )}
        </div>

        <div className="field-block">
          <span className="field-label">지금 실력</span>
          <div className="chip-row">
            {LEVEL_CHIPS.map((level) => (
              <button
                key={level.value}
                type="button"
                className={currentLevel === level.value ? "chip active" : "chip"}
                onClick={() => setCurrentLevel(level.value)}
                title={level.hint}
              >
                {level.label}
              </button>
            ))}
          </div>
        </div>

        <div className="field-block">
          <span className="field-label">하루 학습 시간</span>
          <div className="chip-row">
            {MINUTE_CHIPS.map((m) => (
              <button
                key={m}
                type="button"
                className={dailyMinutes === m ? "chip active" : "chip"}
                onClick={() => setDailyMinutes(m)}
              >
                {m}분{m <= 10 ? " ·짧음" : ""}
              </button>
            ))}
          </div>
          <p className="audio-hint">
            5~10분은 복습·미니 쉐도잉 위주, 15~20분은 문법까지, 25분 이상만 전체 루틴입니다.
          </p>
        </div>

        <button
          type="button"
          className="ghost-btn more-toggle"
          onClick={() => setShowMore((v) => !v)}
        >
          {showMore ? "세부 옵션 접기" : "목표·기간 등 세부 옵션 (선택)"}
        </button>

        {showMore && (
          <div className="onboarding-more">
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
              학습 목표 (비우면 자동)
              <input
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                placeholder="예: 여행에서 자유롭게 주문·길 묻기"
              />
            </label>
            <label>
              학습 환경 (비우면 자동)
              <input
                value={environment}
                onChange={(e) => setEnvironment(e.target.value)}
                placeholder="예: 출퇴근 시간 활용"
              />
            </label>
            <label>
              관심사 (비우면 자동)
              <input
                value={interests}
                onChange={(e) => setInterests(e.target.value)}
                placeholder="예: 영화, 게임, 요리"
              />
            </label>
          </div>
        )}

        <button type="submit" className="session-start-btn" disabled={!resolvedLanguage}>
          {resolvedLanguage || "언어"} · {LEVEL_CHIPS.find((l) => l.value === currentLevel)?.label}{" "}
          · {dailyMinutes}분으로 시작
        </button>
        <p className="audio-hint onboarding-hint">
          모국어는 한국어로 두고, 나머지 세부 값은 기본값으로 채웁니다. 언제든 설정에서 수정할 수
          있습니다.
        </p>
      </form>
    </div>
  )
}
