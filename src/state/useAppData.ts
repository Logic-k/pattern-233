import { useCallback, useEffect, useRef, useState } from "react"
import { localDateKey } from "../lib/date"
import {
  duePatterns,
  introducePattern,
  learnedPatterns,
  newPatternsQueue,
  patternQuotaFor,
  scheduleAfterPatternReview,
} from "../lib/pattern"
import {
  buildDailyLogFromSession,
  buildPatternSession,
  sessionBudgetFor,
  startSession,
  todaySessionKey,
} from "../lib/session"
import { exportSnapshot, loadAppData, parseSnapshot, saveField } from "../lib/store"
import {
  type AppData,
  type AudioSettings,
  type DailyLog,
  type DailySession,
  DEFAULT_APP_DATA,
  type LearnerProfile,
  type PatternStudyState,
  type StepLog,
} from "../types"

/**
 * App state hook for the offline "패턴 233" app. Deterministic session
 * assembly from the 233-pattern dataset — no LLM, no provider keys.
 */

export function useAppData() {
  const [data, setData] = useState<AppData>(DEFAULT_APP_DATA)
  const [ready, setReady] = useState(false)
  const dataRef = useRef(data)
  dataRef.current = data

  useEffect(() => {
    loadAppData().then((loaded) => {
      setData(loaded)
      setReady(true)
    })
  }, [])

  const update = useCallback(<K extends keyof AppData>(key: K, value: AppData[K]) => {
    setData((prev) => {
      const next = { ...prev, [key]: value }
      dataRef.current = next
      return next
    })
    void saveField(key, value)
  }, [])

  const setAudioSettings = useCallback((audio: AudioSettings) => update("audio", audio), [update])

  const saveProfile = useCallback(
    (profile: LearnerProfile) => {
      const current = dataRef.current
      const prevMinutes = current.profile?.dailyMinutes
      // Changing daily time should rebuild a not-yet-started session for today
      // (pattern quota depends on it).
      if (prevMinutes !== undefined && prevMinutes !== profile.dailyMinutes) {
        const date = todaySessionKey()
        const existing = current.sessions[date]
        if (existing?.status === "ready") {
          const { [date]: _removed, ...rest } = current.sessions
          setData((prev) => {
            const next = { ...prev, profile, sessions: rest }
            dataRef.current = next
            return next
          })
          void saveField("profile", profile)
          void saveField("sessions", rest)
          return
        }
      }
      update("profile", profile)
    },
    [update],
  )

  const saveSession = useCallback(
    (session: DailySession) => {
      const current = dataRef.current
      const sessions = { ...current.sessions, [session.date]: session }
      update("sessions", sessions)
    },
    [update],
  )

  /**
   * Deterministic today-session builder: never-seen patterns (quota-capped) +
   * due reviews from SRS. Idempotent — an existing non-done session is reused.
   */
  const ensureTodaySession = useCallback((): DailySession => {
    const current = dataRef.current
    if (!current.profile) throw new Error("먼저 온보딩에서 프로필을 입력해주세요.")
    const date = todaySessionKey()
    const existing = current.sessions[date]
    if (existing && existing.status !== "done") return existing

    const budget = sessionBudgetFor(current.profile.dailyMinutes)
    const newPatternNums = newPatternsQueue(current.patternStates, patternQuotaFor(budget.minutes))
    const duePatternNums = duePatterns(current.patternStates, budget.srsLimit)
    const combinePatternNums = learnedPatterns(current.patternStates)
    const session = buildPatternSession(date, budget, {
      newPatternNums,
      duePatternNums,
      combinePatternNums,
    })
    saveSession(session)
    return session
  }, [saveSession])

  const beginSession = useCallback(() => {
    const date = todaySessionKey()
    const current = dataRef.current
    const session = current.sessions[date]
    if (!session) return null
    if (session.status === "done") return session
    const started = startSession(session)
    saveSession(started)
    return started
  }, [saveSession])

  const recordStepLog = useCallback(
    (log: StepLog, advance: boolean) => {
      const date = todaySessionKey()
      const current = dataRef.current
      const session = current.sessions[date]
      if (!session) return

      let next: DailySession = {
        ...session,
        stepLogs: [...session.stepLogs.filter((l) => l.stepId !== log.stepId), log],
      }
      if (advance) {
        const nextIndex = session.currentStepIndex + 1
        const done = nextIndex >= session.steps.length
        next = {
          ...next,
          currentStepIndex: done ? session.currentStepIndex : nextIndex,
          status: done ? "done" : "in-progress",
        }
        if (done) {
          next.completedAt = new Date().toISOString()
        }
      }
      saveSession(next)
    },
    [saveSession],
  )

  const completeSession = useCallback(
    (confidenceRating: number, notes = "") => {
      const date = todaySessionKey()
      const current = dataRef.current
      let session = current.sessions[date]
      if (!session) return

      if (session.status !== "done") {
        session = {
          ...session,
          status: "done",
          completedAt: new Date().toISOString(),
        }
        saveSession(session)
      }

      const entry = buildDailyLogFromSession(session, confidenceRating, notes)
      const existingIndex = current.dailyLogs.findIndex((l) => l.date === date)
      const nextLogs = [...current.dailyLogs]
      const prev = existingIndex >= 0 ? nextLogs[existingIndex] : undefined
      if (prev) {
        // Merge: keep higher counters if re-saving.
        nextLogs[existingIndex] = {
          ...entry,
          speakingMinutes: Math.max(prev.speakingMinutes, entry.speakingMinutes),
          listeningMinutes: Math.max(prev.listeningMinutes, entry.listeningMinutes),
          vocabReviewed: Math.max(prev.vocabReviewed, entry.vocabReviewed),
          vocabNew: Math.max(prev.vocabNew, entry.vocabNew),
          patternsIntroduced: Math.max(prev.patternsIntroduced ?? 0, entry.patternsIntroduced ?? 0),
          patternsReviewed: Math.max(prev.patternsReviewed ?? 0, entry.patternsReviewed ?? 0),
        }
      } else {
        nextLogs.push(entry)
      }
      update("dailyLogs", nextLogs)
    },
    [saveSession, update],
  )

  /** Apply one pattern-review result to the Leitner SRS state (v6). */
  const reviewPattern = useCallback(
    (patternNum: number, remembered: boolean) => {
      const current = dataRef.current
      const prev = current.patternStates[patternNum]
      const nextState: PatternStudyState = prev
        ? scheduleAfterPatternReview(prev, remembered)
        : introducePattern(patternNum)
      update("patternStates", { ...current.patternStates, [patternNum]: nextState })
    },
    [update],
  )

  const logToday = useCallback(
    (partial: Omit<DailyLog, "date">) => {
      const date = localDateKey()
      const current = dataRef.current
      const existingIndex = current.dailyLogs.findIndex((l) => l.date === date)
      const entry: DailyLog = { date, ...partial }
      const next = [...current.dailyLogs]
      if (existingIndex >= 0) {
        next[existingIndex] = entry
      } else {
        next.push(entry)
      }
      update("dailyLogs", next)
    },
    [update],
  )

  const exportBackup = useCallback(() => exportSnapshot(dataRef.current), [])

  const importBackup = useCallback(async (json: string) => {
    const parsed = parseSnapshot(json)
    const current = dataRef.current
    const merged: AppData = {
      ...DEFAULT_APP_DATA,
      ...current,
      ...parsed,
      providers: current.providers,
    }
    setData(merged)
    dataRef.current = merged
    await Promise.all(
      (Object.keys(merged) as (keyof AppData)[])
        .filter((key) => key !== "providers")
        .map((key) => saveField(key, merged[key])),
    )
  }, [])

  return {
    data,
    ready,
    setAudioSettings,
    saveProfile,
    ensureTodaySession,
    beginSession,
    recordStepLog,
    completeSession,
    reviewPattern,
    saveSession,
    logToday,
    exportBackup,
    importBackup,
  }
}
