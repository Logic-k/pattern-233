import { useCallback, useEffect, useRef, useState } from "react"
import { type AutomationJob, runAutomationJobs, trimAutomationLog } from "../lib/automation"
import { localDateKey } from "../lib/date"
import { parseModelJsonWithRepair } from "../lib/json"
import { type CompleteOptions, completeWithLLM } from "../lib/llm"
import {
  curriculumPrompt,
  dailySessionPrompt,
  dailyTrainingPrompt,
  grammarPrompt,
  immersionPrompt,
  progressReportPrompt,
  speakingCoachSystemPrompt,
  systemPrompt,
  vocabGenerationPrompt,
} from "../lib/prompts"
import {
  buildDailyLogFromSession,
  buildDegradedSession,
  curriculumWeekNumber,
  needsVocabTopUp,
  newVocabCountForProfile,
  normalizeSessionBundle,
  normalizeStructuredCurriculum,
  type RawCurriculumPayload,
  type RawSessionBundle,
  startSession,
  todaySessionKey,
  weekPlanFor,
} from "../lib/session"
import { dueWords, scheduleAfterReview } from "../lib/srs"
import { exportSnapshot, loadAppData, parseSnapshot, saveField } from "../lib/store"
import {
  type AppData,
  type AudioSettings,
  type AutomationLogEntry,
  type DailyLog,
  type DailySession,
  DEFAULT_APP_DATA,
  type GrammarPattern,
  type LearnerProfile,
  type LlmProvider,
  type ProviderSettings,
  type QuizQuestion,
  type StepLog,
  type VocabWord,
} from "../types"

/**
 * Complete a prompt that must return JSON, tolerating fenced/prefixed output
 * and retrying once with a JSON-only reminder if the first response is invalid.
 */
async function completeJson<T>(options: CompleteOptions): Promise<T> {
  const raw = await completeWithLLM(options)
  return parseModelJsonWithRepair<T>(raw, () =>
    completeWithLLM({
      ...options,
      messages: [
        ...options.messages,
        { role: "assistant", content: raw },
        {
          role: "user",
          content:
            "직전 응답이 유효한 JSON이 아닙니다. 설명, 마크다운, 코드블록 없이 순수 JSON만 다시 출력하세요.",
        },
      ],
    }),
  )
}

export function useAppData() {
  const [data, setData] = useState<AppData>(DEFAULT_APP_DATA)
  const [ready, setReady] = useState(false)
  const [automationRunning, setAutomationRunning] = useState(false)
  const [automationError, setAutomationError] = useState<string | null>(null)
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

  const setProvider = useCallback((provider: LlmProvider) => update("provider", provider), [update])

  const setProviderSettings = useCallback((provider: LlmProvider, settings: ProviderSettings) => {
    setData((prev) => {
      const next = { ...prev, providers: { ...prev.providers, [provider]: settings } }
      dataRef.current = next
      void saveField("providers", next.providers)
      return next
    })
  }, [])

  const setAudioSettings = useCallback((audio: AudioSettings) => update("audio", audio), [update])

  const saveProfile = useCallback((profile: LearnerProfile) => update("profile", profile), [update])

  const activeProvider = useCallback(() => {
    const current = dataRef.current
    const settings = current.providers[current.provider]
    return { provider: current.provider, apiKey: settings.apiKey, model: settings.model }
  }, [])

  const appendAutomationLog = useCallback(
    async (entry: AutomationLogEntry) => {
      const current = dataRef.current
      const nextLog = trimAutomationLog([...current.automationLog, entry])
      update("automationLog", nextLog)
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

  const generateCurriculum = useCallback(async () => {
    const current = dataRef.current
    if (!current.profile) throw new Error("먼저 온보딩에서 프로필을 입력해주세요.")
    const parsed = await completeJson<RawCurriculumPayload>({
      ...activeProvider(),
      system: systemPrompt(),
      messages: [{ role: "user", content: curriculumPrompt(current.profile) }],
      maxTokens: 8000,
    })
    const { content, structured } = normalizeStructuredCurriculum(
      parsed,
      current.profile.durationMonths,
    )
    update("curriculum", {
      generatedAt: new Date().toISOString(),
      content,
      structured,
    })
  }, [activeProvider, update])

  const generateDailyPlan = useCallback(async () => {
    const current = dataRef.current
    if (!current.profile) throw new Error("먼저 온보딩에서 프로필을 입력해주세요.")
    const content = await completeWithLLM({
      ...activeProvider(),
      system: systemPrompt(),
      messages: [{ role: "user", content: dailyTrainingPrompt(current.profile) }],
      maxTokens: 6000,
    })
    update("dailyPlanDoc", { generatedAt: new Date().toISOString(), content })
  }, [activeProvider, update])

  const generateGrammar = useCallback(async () => {
    const current = dataRef.current
    if (!current.profile) throw new Error("먼저 온보딩에서 프로필을 입력해주세요.")
    const parsed = await completeJson<
      {
        title: string
        explanation: string
        examples: string[]
        exercises: {
          type: "multiple-choice" | "fill-blank"
          prompt: string
          options?: string[]
          answer: string
          explanation?: string
        }[]
      }[]
    >({
      ...activeProvider(),
      system: systemPrompt(),
      messages: [{ role: "user", content: grammarPrompt(current.profile) }],
      maxTokens: 3000,
    })
    const patterns: GrammarPattern[] = parsed.map((item, index) => ({
      id: `${Date.now()}-${index}`,
      title: item.title,
      explanation: item.explanation,
      examples: item.examples,
      exercises: item.exercises.map(
        (exercise, exerciseIndex): QuizQuestion => ({
          id: `${Date.now()}-${index}-${exerciseIndex}`,
          type: exercise.type,
          prompt: exercise.prompt,
          answer: exercise.answer,
          ...(exercise.options ? { options: exercise.options } : {}),
          ...(exercise.explanation ? { explanation: exercise.explanation } : {}),
        }),
      ),
    }))
    update("grammarSet", { generatedAt: new Date().toISOString(), patterns })
  }, [activeProvider, update])

  const generateImmersion = useCallback(async () => {
    const current = dataRef.current
    if (!current.profile) throw new Error("먼저 온보딩에서 프로필을 입력해주세요.")
    const content = await completeWithLLM({
      ...activeProvider(),
      system: systemPrompt(),
      messages: [{ role: "user", content: immersionPrompt(current.profile) }],
      maxTokens: 5000,
    })
    update("immersionDoc", { generatedAt: new Date().toISOString(), content })
  }, [activeProvider, update])

  const generateProgressReport = useCallback(
    async (period: "weekly" | "monthly") => {
      const current = dataRef.current
      if (!current.profile) throw new Error("먼저 온보딩에서 프로필을 입력해주세요.")
      const content = await completeWithLLM({
        ...activeProvider(),
        system: systemPrompt(),
        messages: [
          {
            role: "user",
            content: progressReportPrompt(
              current.profile,
              current.dailyLogs,
              current.vocab,
              period,
            ),
          },
        ],
        maxTokens: 6000,
      })
      update("progressReport", { generatedAt: new Date().toISOString(), content })
    },
    [activeProvider, update],
  )

  const generateVocabBatch = useCallback(
    async (count: number) => {
      const current = dataRef.current
      if (!current.profile) throw new Error("먼저 온보딩에서 프로필을 입력해주세요.")
      const startRank = current.vocab.length + 1
      const existingWords = current.vocab.map((w) => w.word)
      const parsed = await completeJson<{ word: string; meaning: string; example: string }[]>({
        ...activeProvider(),
        system: systemPrompt(),
        messages: [
          {
            role: "user",
            content: vocabGenerationPrompt(current.profile, startRank, count, existingWords),
          },
        ],
        maxTokens: 4000,
      })
      const existingSet = new Set(existingWords.map((w) => w.toLowerCase()))
      const newWords: VocabWord[] = []
      for (const [index, item] of parsed.entries()) {
        if (existingSet.has(item.word.toLowerCase())) continue
        existingSet.add(item.word.toLowerCase())
        newWords.push({
          id: `${Date.now()}-${startRank + index}`,
          word: item.word,
          meaning: item.meaning,
          example: item.example,
          rank: startRank + newWords.length,
          box: 0,
          nextReview: new Date().toISOString(),
          correctStreak: 0,
          lapses: 0,
        })
      }
      if (newWords.length === 0) {
        throw new Error("생성된 단어가 모두 기존 목록과 중복됩니다. 다시 시도해 주세요.")
      }
      update("vocab", [...current.vocab, ...newWords])
    },
    [activeProvider, update],
  )

  const ensureTodaySession = useCallback(async (): Promise<DailySession> => {
    const current = dataRef.current
    if (!current.profile) throw new Error("먼저 온보딩에서 프로필을 입력해주세요.")
    const date = todaySessionKey()
    const existing = current.sessions[date]
    if (existing && existing.status !== "done") return existing
    if (existing?.status === "done") return existing

    const week = curriculumWeekNumber(current.profile.createdAt)
    const plan = weekPlanFor(current.curriculum?.structured, week)
    const newCount = newVocabCountForProfile(current.profile)
    const dueCount = dueWords(current.vocab, 999).length

    const settings = current.providers[current.provider]
    if (!settings.apiKey) {
      const degraded = buildDegradedSession(date, week, newCount)
      saveSession(degraded)
      return degraded
    }

    try {
      const raw = await completeJson<RawSessionBundle>({
        ...activeProvider(),
        system: systemPrompt(),
        messages: [
          {
            role: "user",
            content: dailySessionPrompt(current.profile, week, plan, dueCount, newCount),
          },
        ],
        maxTokens: 4000,
      })
      const session = normalizeSessionBundle(raw, { date, week, newVocabCount: newCount })
      saveSession(session)
      return session
    } catch {
      const degraded = buildDegradedSession(date, week, newCount)
      saveSession(degraded)
      return degraded
    }
  }, [activeProvider, saveSession])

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
        }
      } else {
        nextLogs.push(entry)
      }
      update("dailyLogs", nextLogs)
    },
    [saveSession, update],
  )

  const reviewWord = useCallback(
    (wordId: string, remembered: boolean) => {
      const current = dataRef.current
      const next = current.vocab.map((w) =>
        w.id === wordId ? scheduleAfterReview(w, remembered) : w,
      )
      update("vocab", next)
    },
    [update],
  )

  const sendSpeakingMessage = useCallback(
    async (userMessage: string, systemOverride?: string) => {
      const current = dataRef.current
      if (!current.profile) throw new Error("먼저 온보딩에서 프로필을 입력해주세요.")
      const history = [
        ...current.speakingChat,
        { role: "user" as const, content: userMessage, createdAt: new Date().toISOString() },
      ]
      update("speakingChat", history)
      const reply = await completeWithLLM({
        ...activeProvider(),
        system: systemOverride ?? speakingCoachSystemPrompt(current.profile),
        messages: history.map((m) => ({ role: m.role, content: m.content })),
        maxTokens: 1500,
      })
      update("speakingChat", [
        ...history,
        { role: "assistant" as const, content: reply, createdAt: new Date().toISOString() },
      ])
    },
    [activeProvider, update],
  )

  /** Lightweight chat used inside a session speaking-mission (does not pollute main chat). */
  const sendSessionSpeaking = useCallback(
    async (
      messages: { role: "user" | "assistant"; content: string }[],
      mission: string,
      targetWords: string[],
    ): Promise<string> => {
      const current = dataRef.current
      if (!current.profile) throw new Error("먼저 온보딩에서 프로필을 입력해주세요.")
      const system =
        speakingCoachSystemPrompt(current.profile) +
        `\n\n[오늘 미션] ${mission}\n[유도 단어] ${targetWords.join(", ") || "자유"}\n` +
        "미션 달성을 돕고, 학습자가 목표 언어로 말한 내용을 자연스럽게 고쳐주세요. 짧게 응답하세요."
      return completeWithLLM({
        ...activeProvider(),
        system,
        messages,
        maxTokens: 800,
      })
    },
    [activeProvider],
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

  const runLaunchAutomation = useCallback(async () => {
    const current = dataRef.current
    if (!current.profile) return

    setAutomationRunning(true)
    setAutomationError(null)

    const jobs: AutomationJob[] = [
      {
        id: "dailySession",
        shouldRun: (d) => {
          const date = todaySessionKey()
          return !d.sessions[date]
        },
        run: async () => {
          const session = await ensureTodaySession()
          return session.degraded ? "degraded session ready" : "session ready"
        },
      },
      {
        id: "vocabTopUp",
        shouldRun: (d) => {
          if (!d.profile) return false
          const settings = d.providers[d.provider]
          if (!settings.apiKey) return false
          return needsVocabTopUp(d.vocab, d.profile)
        },
        run: async () => {
          await generateVocabBatch(20)
          return "vocab topped up"
        },
      },
    ]

    try {
      // Re-read latest data for shouldRun checks; jobs mutate via save helpers.
      await runAutomationJobs(jobs, dataRef.current, appendAutomationLog)
    } catch (err) {
      setAutomationError(err instanceof Error ? err.message : String(err))
    } finally {
      setAutomationRunning(false)
    }
  }, [appendAutomationLog, ensureTodaySession, generateVocabBatch])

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
    automationRunning,
    automationError,
    setProvider,
    setProviderSettings,
    setAudioSettings,
    saveProfile,
    generateCurriculum,
    generateDailyPlan,
    generateGrammar,
    generateImmersion,
    generateProgressReport,
    generateVocabBatch,
    ensureTodaySession,
    beginSession,
    recordStepLog,
    completeSession,
    saveSession,
    runLaunchAutomation,
    reviewWord,
    sendSpeakingMessage,
    sendSessionSpeaking,
    logToday,
    exportBackup,
    importBackup,
  }
}
