import { type ChangeEvent, useState } from "react"
import { localDateKey } from "../lib/date"
import {
  type AudioSettings,
  DURATION_OPTIONS,
  LEVEL_LABELS,
  type LearnerProfile,
  type LlmProvider,
  PROVIDER_LABELS,
  type ProficiencyLevel,
  type ProviderSettings,
  type TtsProviderSetting,
} from "../types"

const LEVELS = Object.keys(LEVEL_LABELS) as ProficiencyLevel[]

const PROVIDERS = Object.keys(PROVIDER_LABELS) as LlmProvider[]

const KEY_PLACEHOLDERS: Record<LlmProvider, string> = {
  anthropic: "sk-ant-...",
  openai: "sk-proj-...",
  gemini: "AIza...",
}

const KEY_HINTS: Record<LlmProvider, string> = {
  anthropic:
    "Claude Pro/Max 구독과는 별개로, console.anthropic.com에서 발급받는 종량제 API 키가 필요합니다.",
  openai:
    "ChatGPT Plus 구독과는 별개로, platform.openai.com에서 발급받는 종량제 API 키가 필요합니다.",
  gemini:
    "Google AI Studio(aistudio.google.com)에서 API 키를 발급받으면 매일 무료 할당량을 쓸 수 있습니다.",
}

export function Settings({
  provider,
  providers,
  profile,
  audio,
  onSelectProvider,
  onSaveProviderSettings,
  onSaveAudioSettings,
  onSaveProfile,
  onExportBackup,
  onImportBackup,
}: {
  provider: LlmProvider
  providers: Record<LlmProvider, ProviderSettings>
  profile: LearnerProfile | null
  audio: AudioSettings
  onSelectProvider: (provider: LlmProvider) => void
  onSaveProviderSettings: (provider: LlmProvider, settings: ProviderSettings) => void
  onSaveAudioSettings: (audio: AudioSettings) => void
  onSaveProfile: (profile: LearnerProfile) => void
  onExportBackup: () => string
  onImportBackup: (json: string) => Promise<void>
}) {
  const [activeTab, setActiveTab] = useState<LlmProvider>(provider)
  const current = providers[activeTab]
  const [draftKey, setDraftKey] = useState(current.apiKey)
  const [draftModel, setDraftModel] = useState(current.model)
  const [saved, setSaved] = useState(false)
  const [audioSaved, setAudioSaved] = useState(false)
  const [profileSaved, setProfileSaved] = useState(false)
  const [ttsProvider, setTtsProvider] = useState<TtsProviderSetting>(audio.ttsProvider)
  const [sttEnabled, setSttEnabled] = useState(audio.sttEnabled)
  const [importError, setImportError] = useState<string | null>(null)
  const [importDone, setImportDone] = useState(false)
  const [draftProfile, setDraftProfile] = useState<LearnerProfile | null>(profile)

  function switchTab(next: LlmProvider) {
    setActiveTab(next)
    setDraftKey(providers[next].apiKey)
    setDraftModel(providers[next].model)
    setSaved(false)
  }

  function handleSave() {
    onSaveProviderSettings(activeTab, { apiKey: draftKey.trim(), model: draftModel.trim() })
    onSelectProvider(activeTab)
    setSaved(true)
    window.setTimeout(() => setSaved(false), 2000)
  }

  function handleExport() {
    const json = onExportBackup()
    const blob = new Blob([json], { type: "application/json" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = `self-language-tutor-backup-${localDateKey()}.json`
    link.click()
    URL.revokeObjectURL(url)
  }

  async function handleImportFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ""
    if (!file) return
    setImportError(null)
    setImportDone(false)
    try {
      const text = await file.text()
      await onImportBackup(text)
      setImportDone(true)
      window.setTimeout(() => setImportDone(false), 2000)
    } catch (err) {
      setImportError(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <div className="screen">
      <h1>설정</h1>
      <div className="settings-card">
        <h2>AI 제공자 연동</h2>
        <p className="subtitle">
          Claude Pro/Max, ChatGPT Plus 같은 구독은 API와 별도 상품이라 앱에서 직접 재사용할 수
          없습니다. 아래 세 제공자 중 하나를 골라 해당 서비스의 API 키를 입력하세요. 현재 사용 중인
          제공자: <strong>{PROVIDER_LABELS[provider]}</strong>
        </p>

        <div className="provider-tabs">
          {PROVIDERS.map((p) => (
            <button
              key={p}
              type="button"
              className={p === activeTab ? "provider-tab active" : "provider-tab"}
              onClick={() => switchTab(p)}
            >
              {PROVIDER_LABELS[p]}
              {p === provider && <span className="provider-badge">사용 중</span>}
            </button>
          ))}
        </div>

        <p className="subtitle">{KEY_HINTS[activeTab]}</p>

        <label>
          API Key
          <input
            type="password"
            value={draftKey}
            onChange={(e) => setDraftKey(e.target.value)}
            placeholder={KEY_PLACEHOLDERS[activeTab]}
          />
        </label>
        <label>
          모델
          <input value={draftModel} onChange={(e) => setDraftModel(e.target.value)} />
        </label>
        <button type="button" onClick={handleSave}>
          이 제공자로 저장하고 사용
        </button>
        {saved && <span className="saved-badge">저장되었습니다</span>}
      </div>

      <div className="settings-card">
        <h2>오디오 · 발음</h2>
        <p className="subtitle">
          시스템 TTS는 OS에 설치된 음성을 무료로 사용합니다. OpenAI TTS는 품질이 더 좋지만 API 키가
          필요하고 동일 문장은 디스크에 캐시됩니다. STT 발음 채점은 OpenAI 키가 있을 때만 동작하며,
          없으면 자가 평가로 대체됩니다.
        </p>
        <label>
          TTS 엔진
          <select
            value={ttsProvider}
            onChange={(e) => setTtsProvider(e.target.value as TtsProviderSetting)}
          >
            <option value="system">시스템 (speechSynthesis, 무료)</option>
            <option value="openai">OpenAI TTS (캐시, API 키 필요)</option>
          </select>
        </label>
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={sttEnabled}
            onChange={(e) => setSttEnabled(e.target.checked)}
          />
          쉐도잉 시 STT 발음 채점 사용 (OpenAI 키 필요)
        </label>
        {!providers.openai.apiKey && (ttsProvider === "openai" || sttEnabled) && (
          <p className="audio-hint">
            OpenAI 탭에서 API 키를 저장해야 프로바이더 TTS/STT가 활성화됩니다.
          </p>
        )}
        <button
          type="button"
          onClick={() => {
            onSaveAudioSettings({ ttsProvider, sttEnabled })
            setAudioSaved(true)
            window.setTimeout(() => setAudioSaved(false), 2000)
          }}
        >
          오디오 설정 저장
        </button>
        {audioSaved && <span className="saved-badge">저장되었습니다</span>}
      </div>

      <div className="settings-card">
        <h2>학습 데이터 백업</h2>
        <p className="subtitle">
          커리큘럼, 어휘, 학습 기록 등을 JSON 파일로 내보내거나 불러올 수 있습니다. 보안을 위해 API
          키는 백업 파일에 포함되지 않으니, 복원 후 설정 탭에서 다시 입력해주세요.
        </p>
        <div className="generated-panel-actions">
          <button type="button" onClick={handleExport}>
            내보내기
          </button>
          <label className="file-import-button">
            가져오기
            <input type="file" accept="application/json" onChange={handleImportFile} hidden />
          </label>
        </div>
        {importDone && <span className="saved-badge">불러오기 완료</span>}
        {importError && <div className="error-banner">{importError}</div>}
      </div>

      {draftProfile && (
        <div className="settings-card">
          <h2>학습자 프로필</h2>
          <p className="subtitle">
            온보딩에서 건너뛴 세부 항목도 여기서 언제든 수정할 수 있습니다. 커리큘럼을 다시 만들면
            새 프로필이 반영됩니다.
          </p>
          <label>
            목표 언어
            <input
              value={draftProfile.targetLanguage}
              onChange={(e) => setDraftProfile({ ...draftProfile, targetLanguage: e.target.value })}
            />
          </label>
          <label>
            모국어
            <input
              value={draftProfile.nativeLanguage}
              onChange={(e) => setDraftProfile({ ...draftProfile, nativeLanguage: e.target.value })}
            />
          </label>
          <label>
            현재 실력
            <select
              value={draftProfile.currentLevel}
              onChange={(e) =>
                setDraftProfile({
                  ...draftProfile,
                  currentLevel: e.target.value as ProficiencyLevel,
                })
              }
            >
              {LEVELS.map((level) => (
                <option key={level} value={level}>
                  {LEVEL_LABELS[level]}
                </option>
              ))}
            </select>
          </label>
          <label>
            하루 학습 시간 (분)
            <input
              type="number"
              min={5}
              max={480}
              step={5}
              value={draftProfile.dailyMinutes}
              onChange={(e) =>
                setDraftProfile({
                  ...draftProfile,
                  dailyMinutes: Math.max(5, Number(e.target.value) || 5),
                })
              }
            />
          </label>
          <p className="audio-hint">
            5~10분: 미니(쉐도잉+복습+소량 단어) · 15~20분: 짧은 세션(+문법) · 25분+: 전체 루틴
          </p>
          <label>
            목표 학습 기간
            <select
              value={draftProfile.durationMonths}
              onChange={(e) =>
                setDraftProfile({ ...draftProfile, durationMonths: Number(e.target.value) })
              }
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
              value={draftProfile.goal}
              onChange={(e) => setDraftProfile({ ...draftProfile, goal: e.target.value })}
            />
          </label>
          <label>
            학습 환경
            <input
              value={draftProfile.environment}
              onChange={(e) => setDraftProfile({ ...draftProfile, environment: e.target.value })}
            />
          </label>
          <label>
            관심사
            <input
              value={draftProfile.interests}
              onChange={(e) => setDraftProfile({ ...draftProfile, interests: e.target.value })}
            />
          </label>
          <button
            type="button"
            onClick={() => {
              if (!draftProfile.targetLanguage.trim()) return
              onSaveProfile({
                ...draftProfile,
                targetLanguage: draftProfile.targetLanguage.trim(),
                nativeLanguage: draftProfile.nativeLanguage.trim() || "한국어",
              })
              setProfileSaved(true)
              window.setTimeout(() => setProfileSaved(false), 2000)
            }}
          >
            프로필 저장
          </button>
          {profileSaved && <span className="saved-badge">저장되었습니다</span>}
        </div>
      )}
    </div>
  )
}
