import { describe, expect, it } from "vitest"
import type { VocabWord } from "../types"
import { dueWords, newWordsQueue, scheduleAfterReview } from "./srs"

function makeWord(overrides: Partial<VocabWord> = {}): VocabWord {
  return {
    id: "1",
    word: "test",
    meaning: "테스트",
    example: "This is a test.",
    rank: 1,
    box: 0,
    nextReview: new Date().toISOString(),
    correctStreak: 0,
    lapses: 0,
    ...overrides,
  }
}

describe("scheduleAfterReview", () => {
  it("advances the box and pushes the next review out when remembered", () => {
    const word = makeWord({ box: 1 })
    const next = scheduleAfterReview(word, true)
    expect(next.box).toBe(2)
    expect(next.correctStreak).toBe(1)
    expect(new Date(next.nextReview).getTime()).toBeGreaterThan(Date.now())
  })

  it("resets to box 1 and records a lapse when forgotten", () => {
    const word = makeWord({ box: 4, correctStreak: 3 })
    const next = scheduleAfterReview(word, false)
    expect(next.box).toBe(1)
    expect(next.correctStreak).toBe(0)
    expect(next.lapses).toBe(1)
  })
})

describe("dueWords / newWordsQueue", () => {
  it("only returns words whose nextReview has passed, sorted by rank", () => {
    const past = makeWord({
      id: "a",
      rank: 2,
      box: 1,
      nextReview: new Date(Date.now() - 1000).toISOString(),
    })
    const future = makeWord({
      id: "b",
      rank: 1,
      box: 1,
      nextReview: new Date(Date.now() + 100000).toISOString(),
    })
    const result = dueWords([future, past])
    expect(result.map((w) => w.id)).toEqual(["a"])
  })

  it("returns unintroduced (box 0) words as the new-words queue", () => {
    const fresh = makeWord({ id: "a", box: 0 })
    const reviewed = makeWord({ id: "b", box: 1 })
    const result = newWordsQueue([fresh, reviewed])
    expect(result.map((w) => w.id)).toEqual(["a"])
  })
})
