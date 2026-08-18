import { describe, expect, test } from "vitest"
import type { PatternStudyState } from "../types"
import {
  boxDistribution,
  duePatterns,
  introducePattern,
  learnedPatterns,
  newPatternsQueue,
  patternQuotaFor,
  patternStats,
  scheduleAfterPatternReview,
} from "./pattern"

describe("patternQuotaFor", () => {
  test("scales new-pattern quota with dailyMinutes", () => {
    expect(patternQuotaFor(5)).toBe(2)
    expect(patternQuotaFor(8)).toBe(3)
    expect(patternQuotaFor(10)).toBe(3)
    expect(patternQuotaFor(15)).toBe(4)
    expect(patternQuotaFor(20)).toBe(4)
    expect(patternQuotaFor(25)).toBe(6)
    expect(patternQuotaFor(30)).toBe(6)
    expect(patternQuotaFor(45)).toBe(8)
    expect(patternQuotaFor(90)).toBe(8)
  })
})

describe("introducePattern", () => {
  test("creates a fresh box-0 state due immediately", () => {
    const now = new Date("2026-08-16T09:00:00.000Z")
    const state = introducePattern(7, now)
    expect(state).toEqual({
      box: 0,
      nextReview: now.toISOString(),
      correctStreak: 0,
      lapses: 0,
      introducedAt: now.toISOString(),
    })
  })
})

describe("scheduleAfterPatternReview", () => {
  const base: PatternStudyState = {
    box: 0,
    nextReview: "2026-08-16T09:00:00.000Z",
    correctStreak: 0,
    lapses: 0,
    introducedAt: "2026-08-16T09:00:00.000Z",
  }
  const now = new Date("2026-08-16T12:00:00.000Z")

  test("remembered climbs one box and schedules the next interval", () => {
    const next = scheduleAfterPatternReview(base, true, now)
    expect(next.box).toBe(1)
    expect(next.correctStreak).toBe(1)
    expect(next.lapses).toBe(0)
    // box 1 interval = 1 day
    expect(next.nextReview).toBe("2026-08-17T12:00:00.000Z")
    expect(next.lastReviewed).toBe(now.toISOString())
  })

  test("remembered caps at the final box", () => {
    const mastered: PatternStudyState = { ...base, box: 5 }
    const next = scheduleAfterPatternReview(mastered, true, now)
    expect(next.box).toBe(5)
    // box 5 interval = 35 days
    expect(next.nextReview).toBe("2026-09-20T12:00:00.000Z")
  })

  test("lapse drops to box 1, resets streak, increments lapses", () => {
    const learning: PatternStudyState = { ...base, box: 3, correctStreak: 2, lapses: 1 }
    const next = scheduleAfterPatternReview(learning, false, now)
    expect(next.box).toBe(1)
    expect(next.correctStreak).toBe(0)
    expect(next.lapses).toBe(2)
    expect(next.nextReview).toBe("2026-08-17T12:00:00.000Z")
  })
})

describe("newPatternsQueue", () => {
  test("returns never-introduced patterns ascending, capped by limit", () => {
    const states: Record<number, PatternStudyState> = {
      1: introducePattern(1, new Date("2026-08-16T09:00:00.000Z")),
      2: introducePattern(2, new Date("2026-08-16T09:00:00.000Z")),
      // 3 → 9 skipped intentionally; 10.. should be dequeued
      10: introducePattern(10, new Date("2026-08-16T09:00:00.000Z")),
    }
    expect(newPatternsQueue(states, 5)).toEqual([3, 4, 5, 6, 7])
    expect(newPatternsQueue(states, 50).slice(0, 5)).toEqual([3, 4, 5, 6, 7])
  })

  test("returns all patterns when nothing is introduced yet", () => {
    expect(newPatternsQueue({}, 3)).toEqual([1, 2, 3])
  })
})

describe("duePatterns", () => {
  const now = new Date("2026-08-20T12:00:00.000Z")
  const mk = (_num: number, nextReview: string, box = 1): PatternStudyState => ({
    box,
    nextReview,
    correctStreak: 0,
    lapses: 0,
    introducedAt: "2026-08-16T09:00:00.000Z",
  })

  test("returns only due patterns, most-overdue first", () => {
    const states: Record<number, PatternStudyState> = {
      1: mk(1, "2026-08-18T00:00:00.000Z"), // most overdue
      2: mk(2, "2026-08-21T00:00:00.000Z"), // not due yet
      3: mk(3, "2026-08-19T00:00:00.000Z"),
      4: mk(4, "2026-08-20T12:00:00.000Z"), // due exactly at cutoff
    }
    expect(duePatterns(states, 10, now)).toEqual([1, 3, 4])
  })

  test("respects the limit", () => {
    const states: Record<number, PatternStudyState> = {
      1: mk(1, "2026-08-18T00:00:00.000Z"),
      2: mk(2, "2026-08-18T00:00:00.000Z"),
      3: mk(3, "2026-08-18T00:00:00.000Z"),
    }
    expect(duePatterns(states, 2, now)).toEqual([1, 2])
  })

  test("empty states produce an empty queue", () => {
    expect(duePatterns({}, 10, now)).toEqual([])
  })
})

describe("learnedPatterns", () => {
  const mk = (box: number): PatternStudyState => ({
    box,
    nextReview: "2026-08-21T00:00:00.000Z",
    correctStreak: box >= 1 ? 1 : 0,
    lapses: 0,
    introducedAt: "2026-08-16T09:00:00.000Z",
  })

  test("returns only patterns that survived a review (box >= 1)", () => {
    const states: Record<number, PatternStudyState> = {
      1: mk(0), // box 0 — excluded
      2: mk(1),
      3: mk(2),
      5: mk(3),
    }
    expect(learnedPatterns(states, 10)).toEqual([2, 3, 5])
  })

  test("orders fragile (low box) patterns first, then by number", () => {
    const states: Record<number, PatternStudyState> = {
      10: mk(2),
      4: mk(1),
      7: mk(1),
      2: mk(3),
    }
    expect(learnedPatterns(states, 10)).toEqual([4, 7, 10, 2])
  })

  test("caps the queue at the limit", () => {
    const states: Record<number, PatternStudyState> = {
      1: mk(1),
      2: mk(1),
      3: mk(1),
      4: mk(1),
    }
    expect(learnedPatterns(states, 3)).toEqual([1, 2, 3])
  })

  test("empty states produce an empty queue", () => {
    expect(learnedPatterns({}, 3)).toEqual([])
  })
})

describe("patternStats", () => {
  const now = new Date("2026-08-20T12:00:00.000Z")
  const mk = (box: number, nextReview: string): PatternStudyState => ({
    box,
    nextReview,
    correctStreak: 0,
    lapses: 0,
    introducedAt: "2026-08-16T09:00:00.000Z",
  })

  test("counts introduced / learning / mastered / due", () => {
    const states: Record<number, PatternStudyState> = {
      1: mk(0, "2026-08-16T09:00:00.000Z"), // introduced, box 0 (not learning/mastered)
      2: mk(1, "2026-08-19T00:00:00.000Z"), // learning, due
      3: mk(2, "2026-08-25T00:00:00.000Z"), // learning, not due
      4: mk(3, "2026-09-01T00:00:00.000Z"), // mastered, not due
      5: mk(6, "2026-08-18T00:00:00.000Z"), // mastered (box >= 3), due
    }
    const stats = patternStats(states, now)
    expect(stats.total).toBe(233)
    expect(stats.introduced).toBe(5)
    expect(stats.learning).toBe(2)
    expect(stats.mastered).toBe(2)
    expect(stats.due).toBe(3)
  })

  test("empty states are all-new", () => {
    const stats = patternStats({}, now)
    expect(stats.introduced).toBe(0)
    expect(stats.learning).toBe(0)
    expect(stats.mastered).toBe(0)
    expect(stats.due).toBe(0)
  })
})

describe("boxDistribution", () => {
  test("maps SRS state into per-box counts", () => {
    const states: Record<number, PatternStudyState> = {
      1: introducePattern(1, new Date("2026-08-16T09:00:00.000Z")), // box 0
      2: { ...introducePattern(2, new Date("2026-08-16T09:00:00.000Z")), box: 1 },
      3: { ...introducePattern(3, new Date("2026-08-16T09:00:00.000Z")), box: 3 },
      4: { ...introducePattern(4, new Date("2026-08-16T09:00:00.000Z")), box: 5 },
    }
    expect(boxDistribution(states)).toEqual([1, 1, 0, 1, 0, 1])
  })
})
