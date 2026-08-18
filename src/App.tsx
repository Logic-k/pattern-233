import { useState } from "react"
import { Dashboard } from "./components/Dashboard"
import { Onboarding } from "./components/Onboarding"
import { Patterns } from "./components/Patterns"
import { ProgressScreen } from "./components/Progress"
import { SessionPlayer } from "./components/SessionPlayer"
import { Settings } from "./components/Settings"
import { Sidebar, type ViewKey } from "./components/Sidebar"
import { todaySessionKey } from "./lib/session"
import { useAppData } from "./state/useAppData"

export function App() {
  const {
    data,
    ready,
    setAudioSettings,
    saveProfile,
    ensureTodaySession,
    beginSession,
    recordStepLog,
    completeSession,
    reviewPattern,
    exportBackup,
    importBackup,
  } = useAppData()
  const [view, setView] = useState<ViewKey>("dashboard")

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
        {view === "dashboard" && <Dashboard data={data} onNavigate={setView} />}
        {view === "daily" && (
          <SessionPlayer
            data={data}
            session={todaySession}
            onEnsureSession={ensureTodaySession}
            onBegin={beginSession}
            onRecordStep={recordStepLog}
            onCompleteSession={completeSession}
            onReviewPattern={reviewPattern}
          />
        )}
        {view === "patterns" && <Patterns data={data} />}
        {view === "progress" && <ProgressScreen data={data} />}
        {view === "settings" && (
          <Settings
            profile={data.profile}
            audio={data.audio}
            openaiKey={data.providers.openai.apiKey}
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
