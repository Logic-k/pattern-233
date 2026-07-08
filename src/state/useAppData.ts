import { useCallback, useEffect, useState } from "react"
import { localDateKey } from "../lib/date"
import { parseModelJsonWithRepair } from "../lib/json"
import { type CompleteOptions, completeWithLLM } from "../lib/llm"
import {
  curriculumPrompt,
  dailyTrainingPrompt,
  grammarPrompt,
  immersionPrompt,
  progressReportPrompt,
  speakingCoachSystemPrompt,
  systemPrompt,
  vocabGenerationPrompt,
} from "../lib/prompts"
import { scheduleAfterReview } from "../lib/srs"
import { exportSnapshot, loadAppData, parseSnapshot, saveField } from "../lib/store"
import {
  type AppData,
  type DailyLog,
  DEFAULT_APP_DATA,
  type GrammarPattern,
  type LearnerProfile,
  type LlmProvider,
  type ProviderSettings,
  type QuizQuestion,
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

  useEffect(() => {
    loadAppData().then((loaded) => {
      setData(loaded)
      setReady(true)
    })
  }, [])

  const update = useCallback(<K extends keyof AppData>(key: K, value: AppData[K]) => {
    setData((prev) => ({ ...prev, [key]: value }))
    void saveField(key, value)
  }, [])

  const setProvider = useCallback((provider: LlmProvider) => update("provider", provider), [update])

  const setProviderSettings = useCallback((provider: LlmProvider, settings: ProviderSettings) => {
    setData((prev) => {
      const next = { ...prev, providers: { ...prev.providers, [provider]: settings } }
      void saveField("providers", next.providers)
      return next
    })
  }, [])

  const saveProfile = useCallback((profile: LearnerProfile) => update("profile", profile), [update])

  const activeProvider = useCallback(() => {
    const settings = data.providers[data.provider]
    return { provider: data.provider, apiKey: settings.apiKey, model: settings.model }
  }, [data.provider, data.providers])

  const generateCurriculum = useCallback(async () => {
    if (!data.profile) throw new Error("먼저 온보딩에서 프로필을 입력해주세요.")
    const content = await completeWithLLM({
      ...activeProvider(),
      system: systemPrompt(),
      messages: [{ role: "user", content: curriculumPrompt(data.profile) }],
      maxTokens: 8000,
    })
    update("curriculum", { generatedAt: new Date().toISOString(), content })
  }, [data.profile, activeProvider, update])

  const generateDailyPlan = useCallback(async () => {
    if (!data.profile) throw new Error("먼저 온보딩에서 프로필을 입력해주세요.")
    const content = await completeWithLLM({
      ...activeProvider(),
      system: systemPrompt(),
      messages: [{ role: "user", content: dailyTrainingPrompt(data.profile) }],
      maxTokens: 6000,
    })
    update("dailyPlanDoc", { generatedAt: new Date().toISOString(), content })
  }, [data.profile, activeProvider, update])

  const generateGrammar = useCallback(async () => {
    if (!data.profile) throw new Error("먼저 온보딩에서 프로필을 입력해주세요.")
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
      messages: [{ role: "user", content: grammarPrompt(data.profile) }],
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
  }, [data.profile, activeProvider, update])

  const generateImmersion = useCallback(async () => {
    if (!data.profile) throw new Error("먼저 온보딩에서 프로필을 입력해주세요.")
    const content = await completeWithLLM({
      ...activeProvider(),
      system: systemPrompt(),
      messages: [{ role: "user", content: immersionPrompt(data.profile) }],
      maxTokens: 5000,
    })
    update("immersionDoc", { generatedAt: new Date().toISOString(), content })
  }, [data.profile, activeProvider, update])

  const generateProgressReport = useCallback(
    async (period: "weekly" | "monthly") => {
      if (!data.profile) throw new Error("먼저 온보딩에서 프로필을 입력해주세요.")
      const content = await completeWithLLM({
        ...activeProvider(),
        system: systemPrompt(),
        messages: [
          {
            role: "user",
            content: progressReportPrompt(data.profile, data.dailyLogs, data.vocab, period),
          },
        ],
        maxTokens: 6000,
      })
      update("progressReport", { generatedAt: new Date().toISOString(), content })
    },
    [data.profile, data.dailyLogs, data.vocab, activeProvider, update],
  )

  const generateVocabBatch = useCallback(
    async (count: number) => {
      if (!data.profile) throw new Error("먼저 온보딩에서 프로필을 입력해주세요.")
      const startRank = data.vocab.length + 1
      const parsed = await completeJson<{ word: string; meaning: string; example: string }[]>({
        ...activeProvider(),
        system: systemPrompt(),
        messages: [
          { role: "user", content: vocabGenerationPrompt(data.profile, startRank, count) },
        ],
        maxTokens: 4000,
      })
      const newWords: VocabWord[] = parsed.map((item, index) => ({
        id: `${Date.now()}-${startRank + index}`,
        word: item.word,
        meaning: item.meaning,
        example: item.example,
        rank: startRank + index,
        box: 0,
        nextReview: new Date().toISOString(),
        correctStreak: 0,
        lapses: 0,
      }))
      update("vocab", [...data.vocab, ...newWords])
    },
    [data.profile, data.vocab, activeProvider, update],
  )

  const reviewWord = useCallback(
    (wordId: string, remembered: boolean) => {
      const next = data.vocab.map((w) => (w.id === wordId ? scheduleAfterReview(w, remembered) : w))
      update("vocab", next)
    },
    [data.vocab, update],
  )

  const sendSpeakingMessage = useCallback(
    async (userMessage: string) => {
      if (!data.profile) throw new Error("먼저 온보딩에서 프로필을 입력해주세요.")
      const history = [
        ...data.speakingChat,
        { role: "user" as const, content: userMessage, createdAt: new Date().toISOString() },
      ]
      update("speakingChat", history)
      const reply = await completeWithLLM({
        ...activeProvider(),
        system: speakingCoachSystemPrompt(data.profile),
        messages: history.map((m) => ({ role: m.role, content: m.content })),
        maxTokens: 1500,
      })
      update("speakingChat", [
        ...history,
        { role: "assistant" as const, content: reply, createdAt: new Date().toISOString() },
      ])
    },
    [data.profile, data.speakingChat, activeProvider, update],
  )

  const logToday = useCallback(
    (partial: Omit<DailyLog, "date">) => {
      const date = localDateKey()
      const existingIndex = data.dailyLogs.findIndex((l) => l.date === date)
      const entry: DailyLog = { date, ...partial }
      const next = [...data.dailyLogs]
      if (existingIndex >= 0) {
        next[existingIndex] = entry
      } else {
        next.push(entry)
      }
      update("dailyLogs", next)
    },
    [data.dailyLogs, update],
  )

  const exportBackup = useCallback(() => exportSnapshot(data), [data])

  const importBackup = useCallback(
    async (json: string) => {
      const parsed = parseSnapshot(json)
      const merged: AppData = {
        ...DEFAULT_APP_DATA,
        ...data,
        ...parsed,
        providers: data.providers,
      }
      setData(merged)
      await Promise.all(
        (Object.keys(merged) as (keyof AppData)[])
          .filter((key) => key !== "providers")
          .map((key) => saveField(key, merged[key])),
      )
    },
    [data],
  )

  return {
    data,
    ready,
    setProvider,
    setProviderSettings,
    saveProfile,
    generateCurriculum,
    generateDailyPlan,
    generateGrammar,
    generateImmersion,
    generateProgressReport,
    generateVocabBatch,
    reviewWord,
    sendSpeakingMessage,
    logToday,
    exportBackup,
    importBackup,
  }
}
