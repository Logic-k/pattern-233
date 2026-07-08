import { type ChangeEvent, useState } from "react"
import { localDateKey } from "../lib/date"
import {
  LEVEL_LABELS,
  type LearnerProfile,
  type LlmProvider,
  PROVIDER_LABELS,
  type ProviderSettings,
} from "../types"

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
  onSelectProvider,
  onSaveProviderSettings,
  onExportBackup,
  onImportBackup,
}: {
  provider: LlmProvider
  providers: Record<LlmProvider, ProviderSettings>
  profile: LearnerProfile | null
  onSelectProvider: (provider: LlmProvider) => void
  onSaveProviderSettings: (provider: LlmProvider, settings: ProviderSettings) => void
  onExportBackup: () => string
  onImportBackup: (json: string) => Promise<void>
}) {
  const [activeTab, setActiveTab] = useState<LlmProvider>(provider)
  const current = providers[activeTab]
  const [draftKey, setDraftKey] = useState(current.apiKey)
  const [draftModel, setDraftModel] = useState(current.model)
  const [saved, setSaved] = useState(false)
  const [importError, setImportError] = useState<string | null>(null)
  const [importDone, setImportDone] = useState(false)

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

      {profile && (
        <div className="settings-card">
          <h2>학습자 프로필</h2>
          <ul className="profile-summary">
            <li>목표 언어: {profile.targetLanguage}</li>
            <li>모국어: {profile.nativeLanguage}</li>
            <li>현재 실력: {LEVEL_LABELS[profile.currentLevel]}</li>
            <li>하루 학습 시간: {profile.dailyMinutes}분</li>
            <li>목표 학습 기간: {profile.durationMonths}개월</li>
            <li>목표: {profile.goal}</li>
            <li>학습 환경: {profile.environment}</li>
            <li>관심사: {profile.interests}</li>
          </ul>
        </div>
      )}
    </div>
  )
}
