import { PATTERN_COUNT } from "../data/patterns"
import type { PatternStudyState } from "../types"

/**
 * Leitner SRS for the 233-pattern curriculum. Box 0 = just introduced,
 * box 1..2 = learning, box 3+ = mastered. All functions are pure and
 * unit-testable.
 */

const BOX_INTERVALS_DAYS = [0, 1, 3, 7, 16, 35]

function addDays(base: Date, days: number): string {
  const date = new Date(base)
  date.setDate(date.getDate() + days)
  return date.toISOString()
}

/**
 * Daily new-pattern quota driven by the learner's dailyMinutes budget.
 * Scaled down hard for micro sessions so short-budget learners are not
 * handed a full pattern pile.
 */
export function patternQuotaFor(dailyMinutes: number): number {
  if (dailyMinutes <= 5) return 2
  if (dailyMinutes <= 10) return 3
  if (dailyMinutes <= 20) return 4
  if (dailyMinutes <= 30) return 6
  return 8
}

/** Initial SRS state for a pattern introduced right now (due for review immediately). */
export function introducePattern(_num: number, now: Date = new Date()): PatternStudyState {
  const stamp = now.toISOString()
  return { box: 0, nextReview: stamp, correctStreak: 0, lapses: 0, introducedAt: stamp }
}

/**
 * Advance SRS state after a pattern-review answer. Remembered patterns climb
 * one box with the matching interval; lapses drop the pattern back to box 1.
 */
export function scheduleAfterPatternReview(
  state: PatternStudyState,
  remembered: boolean,
  now: Date = new Date(),
): PatternStudyState {
  const stamp = now.toISOString()
  if (remembered) {
    const nextBox = Math.min(state.box + 1, BOX_INTERVALS_DAYS.length - 1)
    return {
      ...state,
      box: nextBox,
      correctStreak: state.correctStreak + 1,
      nextReview: addDays(now, BOX_INTERVALS_DAYS[nextBox] ?? 35),
      lastReviewed: stamp,
    }
  }
  return {
    ...state,
    box: 1,
    correctStreak: 0,
    lapses: state.lapses + 1,
    nextReview: addDays(now, BOX_INTERVALS_DAYS[1] ?? 1),
    lastReviewed: stamp,
  }
}

/** Patterns with no SRS state yet (never introduced), ascending by number. */
export function newPatternsQueue(
  patternStates: Record<number, PatternStudyState>,
  limit = 10,
): number[] {
  const nums: number[] = []
  for (let n = 1; n <= PATTERN_COUNT; n += 1) {
    if (!patternStates[n]) nums.push(n)
    if (nums.length >= limit) break
  }
  return nums
}

/** Patterns whose nextReview has passed, most-overdue first. */
export function duePatterns(
  patternStates: Record<number, PatternStudyState>,
  limit = 20,
  now: Date = new Date(),
): number[] {
  const cutoff = now.getTime()
  return Object.entries(patternStates)
    .filter(([, state]) => new Date(state.nextReview).getTime() <= cutoff)
    .sort((a, b) => {
      const sa = a[1]
      const sb = b[1]
      if (!sa || !sb) return 0
      const byDue = new Date(sa.nextReview).getTime() - new Date(sb.nextReview).getTime()
      if (byDue !== 0) return byDue
      return Number(a[0]) - Number(b[0])
    })
    .map(([num]) => Number(num))
    .slice(0, limit)
}

/**
 * Patterns that have survived at least one review pass (box ≥ 1) — candidates
 * for the dialogue-combination step. Ordered box-ascending (most fragile
 * first) then by number, so the same session deterministically picks the
 * patterns that most need application practice.
 */
export function learnedPatterns(
  patternStates: Record<number, PatternStudyState>,
  limit = 3,
): number[] {
  return Object.entries(patternStates)
    .filter(([, state]) => state.box >= 1)
    .sort((a, b) => {
      const sa = a[1]
      const sb = b[1]
      if (!sa || !sb) return 0
      if (sa.box !== sb.box) return sa.box - sb.box
      return Number(a[0]) - Number(b[0])
    })
    .map(([num]) => Number(num))
    .slice(0, limit)
}

/** Learner-facing pattern stats derived from SRS state (no log history needed). */
export interface PatternStats {
  total: number
  introduced: number
  /** box 1..2 — still fragile. */
  learning: number
  /** box 3+ — due-interval grown to 7+ days. */
  mastered: number
  due: number
}

export function patternStats(
  patternStates: Record<number, PatternStudyState>,
  now: Date = new Date(),
): PatternStats {
  const values = Object.values(patternStates)
  const cutoff = now.getTime()
  return {
    total: PATTERN_COUNT,
    introduced: values.length,
    learning: values.filter((s) => s.box >= 1 && s.box <= 2).length,
    mastered: values.filter((s) => s.box >= 3).length,
    due: values.filter((s) => new Date(s.nextReview).getTime() <= cutoff).length,
  }
}

/** Count of patterns in each box (index 0..5). */
export function boxDistribution(patternStates: Record<number, PatternStudyState>): number[] {
  const counts = new Array<number>(BOX_INTERVALS_DAYS.length).fill(0)
  for (const state of Object.values(patternStates)) {
    const box = Math.min(Math.max(state.box, 0), BOX_INTERVALS_DAYS.length - 1)
    counts[box] = (counts[box] ?? 0) + 1
  }
  return counts
}
