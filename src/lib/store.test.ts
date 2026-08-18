import { describe, expect, it } from "vitest"
import { CURRENT_SCHEMA_VERSION } from "../types"
import { migrate, needsMigration } from "./store"

describe("needsMigration", () => {
  it("treats a store with no schemaVersion as needing migration", () => {
    expect(needsMigration({})).toBe(true)
  })

  it("returns false for a current-version store", () => {
    expect(needsMigration({ schemaVersion: CURRENT_SCHEMA_VERSION })).toBe(false)
  })
})

describe("migrate", () => {
  it("stamps the current version onto a pre-versioning store", () => {
    const result = migrate({ provider: "openai" })
    expect(result.schemaVersion).toBe(CURRENT_SCHEMA_VERSION)
  })

  it("preserves existing user data during migration", () => {
    const vocab = [
      {
        id: "1",
        word: "hola",
        meaning: "안녕",
        example: "¡Hola!",
        rank: 1,
        box: 2,
        nextReview: "2026-07-09T00:00:00.000Z",
        correctStreak: 3,
        lapses: 0,
      },
    ]
    const result = migrate({ provider: "gemini", vocab })
    expect(result.provider).toBe("gemini")
    expect(result.vocab).toEqual(vocab)
  })

  it("fills in defaults for absent fields", () => {
    const result = migrate({})
    expect(result.provider).toBe("anthropic")
    expect(result.vocab).toEqual([])
    expect(result.providers.anthropic.model).toBeTruthy()
  })

  it("backfills durationMonths=3 onto a pre-v2 profile", () => {
    const legacyProfile = {
      targetLanguage: "영어",
      nativeLanguage: "한국어",
      currentLevel: "beginner" as const,
      dailyMinutes: 60,
      goal: "여행",
      environment: "출퇴근",
      interests: "영화",
      createdAt: "2026-07-01T00:00:00.000Z",
    }
    const result = migrate({ schemaVersion: 1, profile: legacyProfile as never })
    expect(result.profile?.durationMonths).toBe(3)
    expect(result.profile?.targetLanguage).toBe("영어")
  })

  it("does not overwrite a duration the user already chose", () => {
    const profile = {
      targetLanguage: "일본어",
      nativeLanguage: "한국어",
      currentLevel: "beginner" as const,
      dailyMinutes: 30,
      durationMonths: 6,
      goal: "회화",
      environment: "집",
      interests: "게임",
      createdAt: "2026-07-01T00:00:00.000Z",
    }
    const result = migrate({ schemaVersion: 2, profile })
    expect(result.profile?.durationMonths).toBe(6)
  })

  it("adds sessions and automationLog when migrating v2 → v3", () => {
    const result = migrate({ schemaVersion: 2, vocab: [] })
    expect(result.schemaVersion).toBe(CURRENT_SCHEMA_VERSION)
    expect(result.sessions).toEqual({})
    expect(result.automationLog).toEqual([])
  })

  it("preserves existing sessions during v3 migrate", () => {
    const sessions = {
      "2026-07-09": {
        date: "2026-07-09",
        curriculumWeek: 1,
        steps: [],
        status: "ready" as const,
        stepLogs: [],
        currentStepIndex: 0,
      },
    }
    const result = migrate({ schemaVersion: 3, sessions })
    expect(result.sessions).toEqual(sessions)
  })

  it("adds default audio settings when migrating v3 → v4", () => {
    const result = migrate({ schemaVersion: 3 })
    expect(result.schemaVersion).toBe(CURRENT_SCHEMA_VERSION)
    expect(result.audio).toEqual({ ttsProvider: "system", sttEnabled: true })
  })

  it("preserves custom audio settings on v4", () => {
    const audio = { ttsProvider: "openai" as const, sttEnabled: false }
    const result = migrate({ schemaVersion: 4, audio })
    expect(result.audio).toEqual(audio)
  })

  it("adds immersionPlan null when migrating v4 → v5", () => {
    const result = migrate({ schemaVersion: 4 })
    expect(result.schemaVersion).toBe(CURRENT_SCHEMA_VERSION)
    expect(result.immersionPlan).toBeNull()
  })

  it("adds empty patternStates when migrating v5 → v6", () => {
    const profile = {
      targetLanguage: "영어",
      nativeLanguage: "한국어",
      currentLevel: "beginner" as const,
      dailyMinutes: 30,
      durationMonths: 3,
      goal: "회화",
      environment: "집",
      interests: "영화",
      createdAt: "2026-07-01T00:00:00.000Z",
    }
    const sessions = {
      "2026-07-09": {
        date: "2026-07-09",
        curriculumWeek: 1,
        steps: [],
        status: "ready" as const,
        stepLogs: [],
        currentStepIndex: 0,
      },
    }
    const audio = { ttsProvider: "openai" as const, sttEnabled: false }
    // v5 store: patternStates absent, dailyLogs absent the new pattern counters.
    const result = migrate({ schemaVersion: 5, provider: "gemini", profile, sessions, audio })
    expect(result.schemaVersion).toBe(CURRENT_SCHEMA_VERSION)
    expect(result.patternStates).toEqual({})
    // Parallel fields preserved losslessly.
    expect(result.provider).toBe("gemini")
    expect(result.profile).toEqual(profile)
    expect(result.sessions).toEqual(sessions)
    expect(result.audio).toEqual(audio)
  })

  it("preserves existing patternStates on v6", () => {
    const patternStates = {
      1: { box: 2, nextReview: "x", correctStreak: 1, lapses: 0, introducedAt: "y" },
    }
    const result = migrate({ schemaVersion: 6, patternStates })
    expect(result.patternStates).toEqual(patternStates)
  })
})
