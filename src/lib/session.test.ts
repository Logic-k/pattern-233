import { describe, expect, it } from "vitest"
import type { VocabWord } from "../types"
import {
  advanceStep,
  buildDailyLogFromSession,
  buildDegradedSession,
  curriculumWeekNumber,
  needsVocabTopUp,
  normalizeSessionBundle,
  normalizeStructuredCurriculum,
  sessionBudgetFor,
  startSession,
  vocabTopUpThreshold,
} from "./session"

describe("curriculumWeekNumber", () => {
  it("returns week 1 on the created day", () => {
    const created = new Date(2026, 6, 1, 10, 0, 0).toISOString()
    const today = new Date(2026, 6, 1, 18, 0, 0)
    expect(curriculumWeekNumber(created, today)).toBe(1)
  })

  it("advances every 7 local days", () => {
    const created = new Date(2026, 6, 1, 10, 0, 0).toISOString()
    expect(curriculumWeekNumber(created, new Date(2026, 6, 7, 12, 0, 0))).toBe(1)
    expect(curriculumWeekNumber(created, new Date(2026, 6, 8, 12, 0, 0))).toBe(2)
    expect(curriculumWeekNumber(created, new Date(2026, 6, 15, 12, 0, 0))).toBe(3)
  })

  it("never goes below week 1 for past createdAt edge cases", () => {
    const future = new Date(2026, 8, 1).toISOString()
    expect(curriculumWeekNumber(future, new Date(2026, 6, 1))).toBe(1)
  })
})

describe("sessionBudgetFor", () => {
  it("uses micro pace for 5–10 minutes without heavy steps", () => {
    const micro = sessionBudgetFor(5)
    expect(micro.pace).toBe("micro")
    expect(micro.include.grammar).toBe(false)
    expect(micro.include.listening).toBe(false)
    expect(micro.include.speaking).toBe(false)
    expect(micro.shadowingSentences).toBeLessThanOrEqual(3)
    expect(micro.newVocabCount).toBeLessThanOrEqual(3)
  })

  it("adds grammar only for short (≤20) and full pipeline above 20", () => {
    expect(sessionBudgetFor(15).include.grammar).toBe(true)
    expect(sessionBudgetFor(15).include.speaking).toBe(false)
    expect(sessionBudgetFor(30).include.speaking).toBe(true)
    expect(sessionBudgetFor(30).include.listening).toBe(true)
  })
})

describe("buildDegradedSession", () => {
  it("only includes local SRS steps and marks degraded", () => {
    const session = buildDegradedSession("2026-07-09", 2, 8)
    expect(session.degraded).toBe(true)
    expect(session.status).toBe("ready")
    expect(session.steps.map((s) => s.kind)).toEqual(["srs-review", "new-vocab"])
    // Default budget (30m) caps new-vocab to the budget quota.
    expect(session.steps[1]).toMatchObject({
      kind: "new-vocab",
      count: sessionBudgetFor(30).newVocabCount,
    })
  })

  it("caps new vocab for a micro budget", () => {
    const budget = sessionBudgetFor(5)
    const session = buildDegradedSession("2026-07-09", 1, 20, budget)
    const newStep = session.steps.find((s) => s.kind === "new-vocab")
    expect(newStep).toMatchObject({ kind: "new-vocab", count: budget.newVocabCount })
  })
})

describe("normalizeSessionBundle", () => {
  const fullPayload = {
    shadowing: [
      { text: "Hello", translation: "안녕" },
      { text: "Hi", translation: "안녕2" },
      { text: "Hey", translation: "안녕3" },
      { text: "Yo", translation: "안녕4" },
    ],
    listeningText: "How are you?",
    grammar: {
      title: "Present simple",
      explanation: "사실/습관",
      examples: ["I work."],
      exercises: [
        {
          type: "multiple-choice" as const,
          prompt: "I ___ every day.",
          options: ["work", "worked"],
          answer: "work",
        },
        {
          type: "fill-blank" as const,
          prompt: "She ____ coffee.",
          answer: "drinks",
        },
      ],
    },
    speakingMission: "카페에서 주문하기",
    targetWords: ["coffee", "please"],
  }

  it("builds ordered steps from a full LLM payload on a standard budget", () => {
    const session = normalizeSessionBundle(fullPayload, {
      date: "2026-07-09",
      week: 1,
      newVocabCount: 5,
      budget: sessionBudgetFor(30),
    })
    expect(session.degraded).toBe(false)
    expect(session.pace).toBe("standard")
    expect(session.steps.map((s) => s.kind)).toEqual([
      "shadowing",
      "srs-review",
      "new-vocab",
      "grammar-quiz",
      "listening",
      "speaking-mission",
    ])
  })

  it("drops heavy steps for a micro budget", () => {
    const session = normalizeSessionBundle(fullPayload, {
      date: "2026-07-09",
      week: 1,
      newVocabCount: 5,
      budget: sessionBudgetFor(5),
    })
    expect(session.pace).toBe("micro")
    expect(session.steps.map((s) => s.kind)).toEqual(["shadowing", "srs-review", "new-vocab"])
    const shadow = session.steps.find((s) => s.kind === "shadowing")
    if (shadow?.kind === "shadowing") {
      expect(shadow.sentences.length).toBeLessThanOrEqual(2)
    }
  })

  it("falls back to degraded when payload is empty", () => {
    const session = normalizeSessionBundle({}, { date: "2026-07-09", week: 1, newVocabCount: 5 })
    // Empty shadowing/grammar still keeps srs + new-vocab from the fixed pipeline.
    expect(session.steps.some((s) => s.kind === "srs-review")).toBe(true)
    expect(session.steps.some((s) => s.kind === "new-vocab")).toBe(true)
  })
})

describe("normalizeStructuredCurriculum", () => {
  it("keeps markdown and normalizes weeks", () => {
    const result = normalizeStructuredCurriculum(
      {
        markdown: "# Plan\n\nHello",
        weeks: [{ week: 1, theme: "생존", grammarFocus: ["be동사"], vocabDomains: ["인사"] }],
      },
      3,
    )
    expect(result.content).toContain("# Plan")
    expect(result.structured.weeks[0]?.theme).toBe("생존")
  })

  it("pads empty weeks for the full duration", () => {
    const result = normalizeStructuredCurriculum({ markdown: "x" }, 1)
    expect(result.structured.weeks.length).toBe(4)
  })
})

describe("session progress helpers", () => {
  it("startSession flips status and stamps startedAt", () => {
    const base = buildDegradedSession("2026-07-09", 1, 5)
    const started = startSession(base)
    expect(started.status).toBe("in-progress")
    expect(started.startedAt).toBeTruthy()
  })

  it("advanceStep completes after the last step", () => {
    const base = startSession(buildDegradedSession("2026-07-09", 1, 5))
    const firstId = base.steps[0]?.id ?? "missing"
    const secondId = base.steps[1]?.id ?? "missing"
    const afterFirst = advanceStep(base, {
      stepId: firstId,
      seconds: 30,
      meta: { reviewed: 3 },
    })
    expect(afterFirst.status).toBe("in-progress")
    expect(afterFirst.currentStepIndex).toBe(1)

    const done = advanceStep(afterFirst, {
      stepId: secondId,
      seconds: 60,
      meta: { learned: 2 },
    })
    expect(done.status).toBe("done")
    expect(done.completedAt).toBeTruthy()
  })

  it("buildDailyLogFromSession aggregates timers and meta", () => {
    let session = startSession(buildDegradedSession("2026-07-09", 1, 5))
    const firstId = session.steps[0]?.id ?? "missing"
    const secondId = session.steps[1]?.id ?? "missing"
    session = advanceStep(session, {
      stepId: firstId,
      seconds: 120,
      meta: { reviewed: 4 },
    })
    session = advanceStep(session, {
      stepId: secondId,
      seconds: 90,
      meta: { learned: 3 },
    })
    // Inject a speaking step log manually for aggregation coverage.
    session = {
      ...session,
      steps: [
        ...session.steps,
        {
          id: "shadowing-x",
          kind: "shadowing",
          sentences: [{ text: "Hi", translation: "안녕" }],
        },
      ],
      stepLogs: [...session.stepLogs, { stepId: "shadowing-x", seconds: 180, score: 4 }],
    }
    const log = buildDailyLogFromSession(session, 5, "good day")
    expect(log.date).toBe("2026-07-09")
    expect(log.vocabReviewed).toBe(4)
    expect(log.vocabNew).toBe(3)
    expect(log.speakingMinutes).toBe(3) // 180s
    expect(log.confidenceRating).toBe(5)
    expect(log.pronunciationScore).toBe(4)
    expect(log.notes).toBe("good day")
  })
})

describe("needsVocabTopUp", () => {
  const profile = {
    targetLanguage: "영어",
    nativeLanguage: "한국어",
    currentLevel: "beginner" as const,
    dailyMinutes: 60,
    durationMonths: 3,
    goal: "회화",
    environment: "집",
    interests: "영화",
    createdAt: "2026-07-01T00:00:00.000Z",
  }

  function word(id: string, box: number): VocabWord {
    return {
      id,
      word: id,
      meaning: id,
      example: id,
      rank: 1,
      box,
      nextReview: new Date().toISOString(),
      correctStreak: 0,
      lapses: 0,
    }
  }

  it("requests top-up when fresh queue is below threshold", () => {
    const threshold = vocabTopUpThreshold(profile)
    const vocab = Array.from({ length: threshold - 1 }, (_, i) => word(`w${i}`, 0))
    expect(needsVocabTopUp(vocab, profile)).toBe(true)
  })

  it("is satisfied when enough new words exist", () => {
    const threshold = vocabTopUpThreshold(profile)
    const vocab = Array.from({ length: threshold }, (_, i) => word(`w${i}`, 0))
    expect(needsVocabTopUp(vocab, profile)).toBe(false)
  })
})
