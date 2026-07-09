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
  sessionBudgetFor,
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

  const saveProfile = useCallback(
    (profile: LearnerProfile) => {
      const current = dataRef.current
      const prevMinutes = current.profile?.dailyMinutes
      // Changing daily time should rebuild a not-yet-started session for today.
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
        title?: string
        explanation?: string
        examples?: string[]
        exercises?: {
          type?: "multiple-choice" | "fill-blank" | string
          prompt?: string
          options?: string[]
          answer?: string
          explanation?: string
        }[]
      }[]
    >({
      ...activeProvider(),
      system: systemPrompt(),
      messages: [{ role: "user", content: grammarPrompt(current.profile) }],
      maxTokens: 6000,
    })
    if (!Array.isArray(parsed) || parsed.length === 0) {
      throw new Error("문법 패턴을 받지 못했습니다. 다시 생성해 주세요.")
    }
    const patterns: GrammarPattern[] = parsed
      .filter((item) => item.title && item.explanation)
      .slice(0, 5)
      .map((item, index) => {
        const exercises = (item.exercises ?? [])
          .filter((e) => e.prompt && e.answer)
          .slice(0, 2)
          .map((exercise, exerciseIndex): QuizQuestion => {
            const type = exercise.type === "fill-blank" ? "fill-blank" : "multiple-choice"
            const q: QuizQuestion = {
              id: `${Date.now()}-${index}-${exerciseIndex}`,
              type,
              prompt: exercise.prompt as string,
              answer: exercise.answer as string,
            }
            if (exercise.options?.length) q.options = exercise.options
            if (exercise.explanation) q.explanation = exercise.explanation
            return q
          })
        return {
          id: `${Date.now()}-${index}`,
          title: item.title as string,
          explanation: item.explanation as string,
          examples: (item.examples ?? []).filter(Boolean).slice(0, 2),
          exercises,
        }
      })
      .filter((p) => p.exercises.length > 0)
    if (patterns.length === 0) {
      throw new Error("유효한 문법 퀴즈를 만들지 못했습니다. 다시 시도해 주세요.")
    }
    update("grammarSet", { generatedAt: new Date().toISOString(), patterns })
  }, [activeProvider, update])

  const generateImmersion = useCallback(async () => {
    const current = dataRef.current
    if (!current.profile) throw new Error("먼저 온보딩에서 프로필을 입력해주세요.")
    const raw = await completeJson<{
      summary?: string
      dailyHabits?: string[]
      tips?: string[]
      slots?: {
        day?: string
        timeSlot?: string
        mediaType?: string
        category?: string
        minutes?: number
        mission?: string
        howTo?: string
      }[]
    }>({
      ...activeProvider(),
      system: systemPrompt(),
      messages: [{ role: "user", content: immersionPrompt(current.profile) }],
      maxTokens: 4500,
    })
    const stamp = Date.now()
    const slots = (raw.slots ?? [])
      .filter((s) => s.mediaType && s.mission)
      .slice(0, 8)
      .map((s, i) => ({
        id: `imm-${stamp}-${i}`,
        day: s.day?.trim() || "매일",
        timeSlot: s.timeSlot?.trim() || "자투리 시간",
        mediaType: s.mediaType?.trim() || "콘텐츠",
        category: s.category?.trim() || "자유 주제",
        minutes: Math.max(5, Math.min(60, Number(s.minutes) || 10)),
        mission: s.mission?.trim() || "듣고 표현 메모하기",
        howTo: s.howTo?.trim() || "재생 후 핵심 표현을 따라 말해 보세요.",
      }))
    if (slots.length === 0) {
      throw new Error("몰입 슬롯을 받지 못했습니다. 다시 생성해 주세요.")
    }
    const plan = {
      generatedAt: new Date().toISOString(),
      summary: raw.summary?.trim() || `${current.profile.targetLanguage} 몰입 루틴`,
      dailyHabits: (raw.dailyHabits ?? []).filter(Boolean).slice(0, 5),
      tips: (raw.tips ?? []).filter(Boolean).slice(0, 5),
      slots,
      completed: {},
    }
    update("immersionPlan", plan)
    // Keep a short text snapshot for backups / older UI paths.
    update("immersionDoc", {
      generatedAt: plan.generatedAt,
      content: [
        `# ${plan.summary}`,
        "",
        ...plan.slots.map(
          (s) =>
            `- **${s.day} ${s.timeSlot}** (${s.minutes}분) ${s.mediaType} · ${s.category} — ${s.mission}`,
        ),
      ].join("\n"),
    })
  }, [activeProvider, update])

  const toggleImmersionSlot = useCallback(
    (slotId: string) => {
      const current = dataRef.current
      if (!current.immersionPlan) return
      const completed = { ...current.immersionPlan.completed }
      completed[slotId] = !completed[slotId]
      update("immersionPlan", { ...current.immersionPlan, completed })
    },
    [update],
  )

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
    const budget = sessionBudgetFor(current.profile.dailyMinutes)
    const newCount = newVocabCountForProfile(current.profile)
    const dueCount = dueWords(current.vocab, budget.srsLimit).length

    const settings = current.providers[current.provider]
    if (!settings.apiKey) {
      const degraded = buildDegradedSession(date, week, newCount, budget)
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
            content: dailySessionPrompt(current.profile, week, plan, dueCount, newCount, {
              minutes: budget.minutes,
              label: budget.label,
              shadowingSentences: budget.shadowingSentences,
              includeGrammar: budget.include.grammar,
              includeListening: budget.include.listening,
              includeSpeaking: budget.include.speaking,
              grammarExerciseLimit: budget.grammarExerciseLimit,
            }),
          },
        ],
        maxTokens: budget.pace === "micro" ? 2000 : 4000,
      })
      const session = normalizeSessionBundle(raw, {
        date,
        week,
        newVocabCount: newCount,
        budget,
      })
      saveSession(session)
      return session
    } catch {
      const degraded = buildDegradedSession(date, week, newCount, budget)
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
      // Keep last 12 turns for context cost; raise maxTokens so answers finish cleanly.
      const windowed = history.slice(-12)
      const reply = await completeWithLLM({
        ...activeProvider(),
        system: systemOverride ?? speakingCoachSystemPrompt(current.profile),
        messages: windowed.map((m) => ({ role: m.role, content: m.content })),
        maxTokens: 2200,
      })
      const text = reply.trim()
      if (!text) {
        throw new Error("코치 응답이 비어 있습니다. 다시 전송해 주세요.")
      }
      update("speakingChat", [
        ...history,
        { role: "assistant" as const, content: text, createdAt: new Date().toISOString() },
      ])
    },
    [activeProvider, update],
  )

  const clearSpeakingChat = useCallback(() => {
    update("speakingChat", [])
  }, [update])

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
    toggleImmersionSlot,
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
    clearSpeakingChat,
    sendSessionSpeaking,
    logToday,
    exportBackup,
    importBackup,
  }
}
