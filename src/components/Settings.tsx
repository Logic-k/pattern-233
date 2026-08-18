import { type ChangeEvent, useState } from "react"
import { localDateKey } from "../lib/date"
import { patternQuotaFor } from "../lib/pattern"
import { sessionBudgetFor } from "../lib/session"
import {
  type AudioSettings,
  DURATION_OPTIONS,
  LEVEL_LABELS,
  type LearnerProfile,
  type ProficiencyLevel,
  type TtsProviderSetting,
} from "../types"

const LEVELS = Object.keys(LEVEL_LABELS) as ProficiencyLevel[]

export function Settings({
  profile,
  audio,
  openaiKey,

  onSaveAudioSettings,
  onSaveProfile,
  onExportBackup,
  onImportBackup,
}: {
  profile: LearnerProfile | null
  audio: AudioSettings
  openaiKey: string

  onSaveAudioSettings: (audio: AudioSettings) => void
  onSaveProfile: (profile: LearnerProfile) => void
  onExportBackup: () => string
  onImportBackup: (json: string) => Promise<void>
}) {
  const [audioSaved, setAudioSaved] = useState(false)
  const [profileSaved, setProfileSaved] = useState(false)
  const [importError, setImportError] = useState<string | null>(null)
  const [importDone, setImportDone] = useState(false)
  const [ttsProvider, setTtsProvider] = useState<TtsProviderSetting>(audio.ttsProvider)
  const [sttEnabled, setSttEnabled] = useState(audio.sttEnabled)
  const [draftProfile, setDraftProfile] = useState<LearnerProfile | null>(profile)

  function handleExport() {
    const json = onExportBackup()
    const blob = new Blob([json], { type: "application/json" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = `pattern-233-backup-${localDateKey()}.json`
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

  const budget = profile ? sessionBudgetFor(profile.dailyMinutes) : null
  const quota = profile ? patternQuotaFor(profile.dailyMinutes) : null

  return (
    <div className="screen">
      <h1>설정</h1>

      <div className="settings-card">
        <h2>학습 루틴</h2>
        <p className="subtitle">
          하루 {profile?.dailyMinutes ?? "-"}분 → {budget?.label ?? "-"} · 매일 새 패턴 약{" "}
          {quota ?? "-"}개 + 복습 {budget?.srsLimit ?? "-"}개
        </p>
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
          따라 말하기 시 STT 발음 채점 사용 (OpenAI 키 필요)
        </label>
        {!openaiKey && (ttsProvider === "openai" || sttEnabled) && (
          <p className="audio-hint">
            OpenAI 키가 등록되어 있지 않아 프로바이더 TTS/STT는 비활성 상태입니다. 시스템 TTS로 계속
            학습할 수 있습니다.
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
          패턴 학습 기록과 프로필을 JSON 파일로 내보내거나 불러올 수 있습니다. 보안을 위해 API 키는
          백업 파일에 포함되지 않습니다.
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
            하루 학습 시간을 바꾸면 내일부터 새 패턴 수와 복습량이 조정됩니다.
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
            5분: 미니(새 패턴 2개 + 복습) · 6~10분: 짧은 루틴(3개) · 11~20분: 짧은 세션(4개) ·
            21~40분: 표준(6~8개) · 40분 초과: 집중(8개)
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
