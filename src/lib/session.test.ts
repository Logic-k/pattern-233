import { describe, expect, it } from "vitest"
import type { DailySession, SessionStep } from "../types"
import { patternQuotaFor } from "./pattern"
import type { PatternSessionInput } from "./session"
import {
  advanceStep,
  buildDailyLogFromSession,
  buildPatternSession,
  sessionBudgetFor,
  startSession,
  todaySessionKey,
} from "./session"

describe("sessionBudgetFor", () => {
  it("uses micro pace for 5–10 minutes without heavy steps", () => {
    const micro = sessionBudgetFor(5)
    expect(micro.pace).toBe("micro")
    expect(micro.include.shadowing).toBe(false)
    expect(micro.include.srsReview).toBe(true)
    expect(micro.include.newVocab).toBe(true)
    expect(micro.include.grammar).toBe(false)
    expect(micro.include.listening).toBe(false)
    expect(micro.include.speaking).toBe(false)
    expect(micro.newVocabCount).toBe(0)
    expect(micro.shadowingSentences).toBe(2)
  })

  it("adds shadowing + grammar for short (≤20) and full pipeline above 20", () => {
    expect(sessionBudgetFor(15).pace).toBe("short")
    expect(sessionBudgetFor(15).include.shadowing).toBe(true)
    expect(sessionBudgetFor(15).include.grammar).toBe(true)
    expect(sessionBudgetFor(15).include.speaking).toBe(false)
    expect(sessionBudgetFor(30).pace).toBe("standard")
    expect(sessionBudgetFor(30).include.speaking).toBe(true)
    expect(sessionBudgetFor(30).include.listening).toBe(true)
  })

  it("labels the long pace above 40 minutes", () => {
    const long = sessionBudgetFor(60)
    expect(long.pace).toBe("long")
    expect(long.include.speaking).toBe(true)
    expect(long.srsLimit).toBe(20)
  })
})

describe("buildPatternSession", () => {
  const budget = sessionBudgetFor(15)

  function stepKinds(session: DailySession): string[] {
    return session.steps.map((s) => s.kind)
  }

  it("orders new patterns before due reviews and caps new count by quota", () => {
    const quota = patternQuotaFor(budget.minutes)
    const input: PatternSessionInput = {
      newPatternNums: Array.from({ length: quota + 5 }, (_, i) => i + 1),
      duePatternNums: [10, 20, 30],
    }
    const session = buildPatternSession("2026-07-09", budget, input)
    expect(stepKinds(session)).toEqual(["new-patterns", "pattern-review"])
    const newStep = session.steps[0]
    const reviewStep = session.steps[1]
    if (newStep?.kind === "new-patterns") {
      expect(newStep.patternIds).toHaveLength(quota)
      expect(newStep.patternIds[0]).toBe(1)
    }
    if (reviewStep?.kind === "pattern-review") {
      expect(reviewStep.patternIds).toEqual([10, 20, 30])
    }
    expect(session.status).toBe("ready")
    expect(session.date).toBe("2026-07-09")
    expect(session.degraded).toBe(false)
    expect(session.pace).toBe("short")
  })

  it("filters invalid pattern numbers and preserves queue order", () => {
    const session = buildPatternSession("2026-07-09", budget, {
      newPatternNums: [0, -3, Number.NaN, 5, 1, 2],
      duePatternNums: [7],
    })
    const newStep = session.steps[0]
    if (newStep?.kind === "new-patterns") {
      expect(newStep.patternIds).toEqual([5, 1, 2])
    }
  })

  it("applies reviewLimit as a hard cap on the review step", () => {
    const session = buildPatternSession(
      "2026-07-09",
      budget,
      { newPatternNums: [1], duePatternNums: [2, 3, 4, 5, 6] },
      { reviewLimit: 2 },
    )
    const reviewStep = session.steps[1]
    if (reviewStep?.kind === "pattern-review") {
      expect(reviewStep.patternIds).toEqual([2, 3])
    }
  })

  it("always renders an empty review step when both queues are empty", () => {
    const session = buildPatternSession("2026-07-09", budget, {
      newPatternNums: [],
      duePatternNums: [],
    })
    expect(session.steps).toHaveLength(1)
    const only = session.steps[0]
    if (only?.kind === "pattern-review") {
      expect(only.patternIds).toEqual([])
    }
    expect(stepKinds(session)).toEqual(["pattern-review"])
  })

  it("adds a pattern-combine step after review when 3+ patterns are learned", () => {
    const session = buildPatternSession("2026-07-09", budget, {
      newPatternNums: [1],
      duePatternNums: [2],
      combinePatternNums: [3, 4, 5],
    })
    expect(stepKinds(session)).toEqual(["new-patterns", "pattern-review", "pattern-combine"])
    const combine = session.steps[2]
    if (combine?.kind === "pattern-combine") {
      expect(combine.patternIds).toEqual([3, 4, 5])
    }
  })

  it("skips the combine step when fewer than 3 patterns are learned", () => {
    const session = buildPatternSession("2026-07-09", budget, {
      newPatternNums: [1],
      duePatternNums: [2],
      combinePatternNums: [3, 4],
    })
    expect(stepKinds(session)).toEqual(["new-patterns", "pattern-review"])
  })

  it("caps the combine step at 3 patterns", () => {
    const session = buildPatternSession("2026-07-09", budget, {
      newPatternNums: [],
      duePatternNums: [],
      combinePatternNums: [1, 2, 3, 4, 5],
    })
    expect(stepKinds(session)).toEqual(["pattern-combine"])
    const combine = session.steps[0]
    if (combine?.kind === "pattern-combine") {
      expect(combine.patternIds).toEqual([1, 2, 3])
    }
  })

  it("filters invalid combine pattern numbers", () => {
    const session = buildPatternSession("2026-07-09", budget, {
      newPatternNums: [],
      duePatternNums: [],
      combinePatternNums: [0, -1, Number.NaN, 2, 3, 4],
    })
    expect(stepKinds(session)).toEqual(["pattern-combine"])
    const combine = session.steps[0]
    if (combine?.kind === "pattern-combine") {
      expect(combine.patternIds).toEqual([2, 3, 4])
    }
  })
})

describe("session progress helpers", () => {
  function patternSession(): DailySession {
    return buildPatternSession("2026-07-09", sessionBudgetFor(15), {
      newPatternNums: [1, 2],
      duePatternNums: [50],
    })
  }

  it("startSession flips status and stamps startedAt", () => {
    const started = startSession(patternSession())
    expect(started.status).toBe("in-progress")
    expect(started.startedAt).toBeTruthy()
    expect(started.currentStepIndex).toBe(0)
  })

  it("advanceStep completes after the last step and stamps completedAt", () => {
    let session = startSession(patternSession())
    const firstId = session.steps[0]?.id ?? "missing"
    const secondId = session.steps[1]?.id ?? "missing"
    session = advanceStep(session, {
      stepId: firstId,
      seconds: 120,
      meta: { patternsIntroduced: 2 },
    })
    expect(session.status).toBe("in-progress")
    expect(session.currentStepIndex).toBe(1)

    const done = advanceStep(session, {
      stepId: secondId,
      seconds: 60,
      meta: { patternsReviewed: 1 },
    })
    expect(done.status).toBe("done")
    expect(done.completedAt).toBeTruthy()
  })

  it("advanceStep replaces a duplicate step log instead of appending", () => {
    let session = startSession(patternSession())
    const firstId = session.steps[0]?.id ?? "missing"
    session = advanceStep(session, {
      stepId: firstId,
      seconds: 30,
      meta: { patternsIntroduced: 1 },
    })
    session = advanceStep(session, {
      stepId: firstId,
      seconds: 90,
      meta: { patternsIntroduced: 2 },
    })
    const logs = session.stepLogs.filter((l) => l.stepId === firstId)
    expect(logs).toHaveLength(1)
    expect(logs[0]?.meta?.patternsIntroduced).toBe(2)
  })
})

describe("buildDailyLogFromSession", () => {
  it("aggregates pattern counters, time and scores from step logs", () => {
    const budget = sessionBudgetFor(30)
    let session = startSession(
      buildPatternSession(
        "2026-07-09",
        budget,
        { newPatternNums: [3, 4], duePatternNums: [9] },
        { reviewLimit: 1 },
      ),
    )
    const stepId = session.steps[0]?.id ?? "missing"
    const reviewId = session.steps[1]?.id ?? "missing"
    session = advanceStep(session, {
      stepId,
      seconds: 150,
      score: 4,
      meta: { patternsIntroduced: 2 },
    })
    session = advanceStep(session, {
      stepId: reviewId,
      seconds: 120,
      score: 5,
      meta: { patternsReviewed: 1 },
    })

    const log = buildDailyLogFromSession(session, 4, "패턴 집중 훈련")
    expect(log.date).toBe("2026-07-09")
    expect(log.patternsIntroduced).toBe(2)
    expect(log.patternsReviewed).toBe(1)
    expect(log.confidenceRating).toBe(4)
    // Pattern step scores are accuracy ratios, not pronunciation — falls back
    // to the confidence rating when no speaking-kind steps are logged.
    expect(log.pronunciationScore).toBe(4)
    expect(log.notes).toBe("패턴 집중 훈련")
  })

  it("keeps vocab timers zero when no legacy steps are logged", () => {
    let session = startSession(
      buildPatternSession("2026-07-09", sessionBudgetFor(15), {
        newPatternNums: [1],
        duePatternNums: [],
      }),
    )
    const stepId = session.steps[0]?.id ?? "missing"
    session = advanceStep(session, { stepId, seconds: 200, meta: { patternsIntroduced: 1 } })
    const log = buildDailyLogFromSession(session, 3)
    expect(log.speakingMinutes).toBe(0)
    expect(log.listeningMinutes).toBe(0)
    expect(log.vocabReviewed).toBe(0)
    expect(log.vocabNew).toBe(0)
  })

  it("falls back to the confidence rating when no scores are present", () => {
    const session = startSession({
      date: "2026-07-09",
      curriculumWeek: 0,
      steps: [{ id: "pattern-review-0", kind: "pattern-review", patternIds: [] } as SessionStep],
      status: "in-progress",
      stepLogs: [],
      currentStepIndex: 0,
      degraded: false,
    })
    const log = buildDailyLogFromSession(session, 5)
    expect(log.pronunciationScore).toBe(5)
    expect(log.patternsReviewed).toBe(0)
  })

  it("counts legacy speaking/listening seconds from shadowing + listening steps", () => {
    const session: DailySession = {
      date: "2026-07-09",
      curriculumWeek: 0,
      steps: [
        { id: "shadowing-0", kind: "shadowing", sentences: [{ text: "Hi", translation: "안녕" }] },
        { id: "listening-1", kind: "listening", source: "tts-dictation", text: "Hello" },
      ],
      status: "in-progress",
      stepLogs: [
        { stepId: "shadowing-0", seconds: 180, score: 4 },
        { stepId: "listening-1", seconds: 120 },
      ],
      currentStepIndex: 0,
      degraded: true,
    }
    const log = buildDailyLogFromSession(session, 4)
    expect(log.speakingMinutes).toBe(3)
    expect(log.listeningMinutes).toBe(2)
    expect(log.pronunciationScore).toBe(4)
  })
})

describe("todaySessionKey", () => {
  it("formats the date with the local date key", () => {
    expect(todaySessionKey(new Date(2026, 6, 9, 14, 30, 0))).toBe("2026-07-09")
  })
})
