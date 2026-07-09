import type { AppData, DailySession, StepLog } from "../types"
import { SessionPlayer } from "./SessionPlayer"

/**
 * Daily training is now the Session Player hub.
 * Manual numeric log fields were removed — the player auto-logs on completion.
 */
export function DailyTraining({
  data,
  session,
  ensureTodaySession,
  beginSession,
  recordStepLog,
  completeSession,
  reviewWord,
  sendSessionSpeaking,
}: {
  data: AppData
  session: DailySession | null
  ensureTodaySession: () => Promise<DailySession>
  beginSession: () => DailySession | null
  recordStepLog: (log: StepLog, advance: boolean) => void
  completeSession: (confidence: number, notes?: string) => void
  reviewWord: (wordId: string, remembered: boolean) => void
  sendSessionSpeaking: (
    messages: { role: "user" | "assistant"; content: string }[],
    mission: string,
    targetWords: string[],
  ) => Promise<string>
}) {
  return (
    <SessionPlayer
      data={data}
      session={session}
      onBegin={beginSession}
      onRecordStep={recordStepLog}
      onCompleteSession={completeSession}
      onReviewWord={reviewWord}
      onSendSpeaking={sendSessionSpeaking}
      onEnsureSession={ensureTodaySession}
    />
  )
}
