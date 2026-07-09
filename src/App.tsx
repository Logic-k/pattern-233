import { useEffect, useState } from "react"
import { DailyTraining } from "./components/DailyTraining"
import { Dashboard } from "./components/Dashboard"
import { Grammar } from "./components/Grammar"
import { Immersion } from "./components/Immersion"
import { Onboarding } from "./components/Onboarding"
import { ProgressScreen } from "./components/Progress"
import { Settings } from "./components/Settings"
import { Sidebar, type ViewKey } from "./components/Sidebar"
import { Speaking } from "./components/Speaking"
import { Vocabulary } from "./components/Vocabulary"
import { todaySessionKey } from "./lib/session"
import { useAppData } from "./state/useAppData"
import { DEFAULT_DURATION_MONTHS } from "./types"

export function App() {
  const {
    data,
    ready,
    automationRunning,
    automationError,
    setProvider,
    setProviderSettings,
    setAudioSettings,
    saveProfile,
    generateCurriculum,
    generateGrammar,
    generateImmersion,
    toggleImmersionSlot,
    generateProgressReport,
    generateVocabBatch,
    ensureTodaySession,
    beginSession,
    recordStepLog,
    completeSession,
    runLaunchAutomation,
    reviewWord,
    sendSpeakingMessage,
    clearSpeakingChat,
    sendSessionSpeaking,
    exportBackup,
    importBackup,
  } = useAppData()
  const [view, setView] = useState<ViewKey>("dashboard")

  // Launch-hook: prepare today's session + top up vocab once profile is ready.
  const profileCreatedAt = data.profile?.createdAt
  useEffect(() => {
    if (!ready || !profileCreatedAt) return
    void runLaunchAutomation()
  }, [ready, profileCreatedAt, runLaunchAutomation])

  if (!ready) {
    return <div className="loading-screen">불러오는 중...</div>
  }

  if (!data.profile) {
    return <Onboarding onSubmit={saveProfile} />
  }

  const todaySession = data.sessions[todaySessionKey()] ?? null

  return (
    <div className="app-shell">
      <Sidebar active={view} onSelect={setView} targetLanguage={data.profile.targetLanguage} />
      <main className="app-content">
        {view === "dashboard" && (
          <DashboardWithGenerate
            data={data}
            onNavigate={setView}
            generateCurriculum={generateCurriculum}
            automationRunning={automationRunning}
            automationError={automationError}
          />
        )}
        {view === "daily" && (
          <DailyTraining
            data={data}
            session={todaySession}
            ensureTodaySession={ensureTodaySession}
            beginSession={beginSession}
            recordStepLog={recordStepLog}
            completeSession={completeSession}
            reviewWord={reviewWord}
            sendSessionSpeaking={sendSessionSpeaking}
          />
        )}
        {view === "vocab" && (
          <Vocabulary data={data} generateVocabBatch={generateVocabBatch} reviewWord={reviewWord} />
        )}
        {view === "grammar" && <Grammar data={data} generateGrammar={generateGrammar} />}
        {view === "speaking" && (
          <Speaking
            data={data}
            sendSpeakingMessage={sendSpeakingMessage}
            clearSpeakingChat={clearSpeakingChat}
          />
        )}
        {view === "immersion" && (
          <Immersion
            data={data}
            generateImmersion={generateImmersion}
            toggleImmersionSlot={toggleImmersionSlot}
          />
        )}
        {view === "progress" && (
          <ProgressScreen data={data} generateProgressReport={generateProgressReport} />
        )}
        {view === "settings" && (
          <Settings
            provider={data.provider}
            providers={data.providers}
            profile={data.profile}
            audio={data.audio}
            onSelectProvider={setProvider}
            onSaveProviderSettings={setProviderSettings}
            onSaveAudioSettings={setAudioSettings}
            onSaveProfile={saveProfile}
            onExportBackup={exportBackup}
            onImportBackup={importBackup}
          />
        )}
      </main>
    </div>
  )
}

function DashboardWithGenerate({
  data,
  onNavigate,
  generateCurriculum,
  automationRunning,
  automationError,
}: {
  data: Parameters<typeof Dashboard>[0]["data"]
  onNavigate: (view: ViewKey) => void
  generateCurriculum: () => Promise<void>
  automationRunning: boolean
  automationError: string | null
}) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleGenerate() {
    setLoading(true)
    setError(null)
    try {
      await generateCurriculum()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div>
      <Dashboard
        data={data}
        onNavigate={onNavigate}
        automationRunning={automationRunning}
        automationError={automationError}
      />
      <div className="generated-panel-actions dashboard-generate">
        <button type="button" onClick={handleGenerate} disabled={loading}>
          {loading
            ? "생성 중..."
            : `${data.profile?.durationMonths ?? DEFAULT_DURATION_MONTHS}개월 커리큘럼 (재)생성`}
        </button>
      </div>
      {error && <div className="error-banner">{error}</div>}
    </div>
  )
}
