import { describe, expect, it } from "vitest"
import type { VocabWord } from "../types"
import {
  buildMatchRounds,
  buildWordBank,
  charDiff,
  checkWordBank,
  comboAfter,
  diffAccuracy,
  isCjk,
  normalizeAnswer,
  tokenizeForWordBank,
  xpFor,
} from "./exercise"

function word(id: string, w: string, meaning: string): VocabWord {
  return {
    id,
    word: w,
    meaning,
    example: `${w} example`,
    rank: 1,
    box: 0,
    nextReview: new Date().toISOString(),
    correctStreak: 0,
    lapses: 0,
  }
}

// Deterministic rng for shuffle-dependent tests.
const fixedRng = () => 0.4

describe("normalizeAnswer", () => {
  it("ignores case, punctuation, and extra spaces", () => {
    expect(normalizeAnswer("  Hello,  WORLD! ")).toBe("hello world")
    expect(normalizeAnswer("¿Cómo estás?")).toBe("cómo estás")
  })
})

describe("isCjk / tokenizeForWordBank", () => {
  it("splits alphabetic sentences into words", () => {
    expect(tokenizeForWordBank("I like green tea.")).toEqual(["I", "like", "green", "tea."])
  })

  it("splits Japanese sentences into characters", () => {
    expect(isCjk("お茶が好きです")).toBe(true)
    expect(tokenizeForWordBank("お茶が好き")).toEqual(["お", "茶", "が", "好", "き"])
  })

  it("treats Korean-free English as non-CJK", () => {
    expect(isCjk("Hello world")).toBe(false)
  })
})

describe("buildWordBank / checkWordBank", () => {
  it("includes every answer token in the bank", () => {
    const ex = buildWordBank("I drink coffee every morning", [], fixedRng)
    const bankTexts = ex.bank.map((t) => t.text).sort()
    expect(bankTexts).toEqual([...ex.answerTokens].sort())
  })

  it("mixes in distractors without duplicating answer words", () => {
    const ex = buildWordBank("I like tea", ["coffee juice"], fixedRng)
    expect(ex.bank.length).toBeGreaterThan(ex.answerTokens.length)
    const texts = ex.bank.map((t) => normalizeAnswer(t.text))
    expect(new Set(texts).size).toBe(texts.length)
  })

  it("dedupes overlapping words across multiple distractor sentences", () => {
    // Both distractors contribute "afraid" — normalized dedup must keep one chip.
    const ex = buildWordBank(
      "I'm glad that we broke up",
      ["I'm afraid that it will rain", "I'm afraid that we'll be late"],
      fixedRng,
    )
    const texts = ex.bank.map((t) => normalizeAnswer(t.text))
    expect(new Set(texts).size).toBe(texts.length)
    expect(texts).toContain("afraid")
  })

  it("accepts the correct order regardless of punctuation/case", () => {
    const ex = buildWordBank("I like tea.", [], fixedRng)
    expect(checkWordBank(ex, ["i", "like", "tea"])).toBe(true)
    expect(checkWordBank(ex, ["tea", "like", "I"])).toBe(false)
  })
})

describe("buildMatchRounds", () => {
  it("chunks words into rounds of the requested size", () => {
    const words = Array.from({ length: 12 }, (_, i) => word(`w${i}`, `word${i}`, `뜻${i}`))
    const rounds = buildMatchRounds(words, 5, fixedRng)
    expect(rounds.map((r) => r.length)).toEqual([5, 5, 2])
  })

  it("folds a trailing single pair into the previous round", () => {
    const words = Array.from({ length: 6 }, (_, i) => word(`w${i}`, `word${i}`, `뜻${i}`))
    const rounds = buildMatchRounds(words, 5, fixedRng)
    expect(rounds.map((r) => r.length)).toEqual([6])
  })
})

describe("charDiff / diffAccuracy", () => {
  it("marks a perfect attempt fully matched", () => {
    const segs = charDiff("hello world", "Hello, world!")
    expect(segs.every((s) => s.match)).toBe(true)
    expect(diffAccuracy("hello world", "hello world")).toBe(1)
  })

  it("marks missing characters as unmatched", () => {
    const segs = charDiff("hello", "helo")
    const missed = segs.filter((s) => !s.match).map((s) => s.text)
    expect(missed.join("")).toBe("l")
  })

  it("returns 0 for an empty attempt", () => {
    expect(diffAccuracy("hello", "")).toBe(0)
  })
})

describe("buildExercisesForStep", () => {
  const base = {
    dueQueue: [word("d1", "run", "달리다"), word("d2", "eat", "먹다"), word("d3", "see", "보다")],
    newQueue: [word("n1", "walk", "걷다")],
    vocabPool: [
      word("d1", "run", "달리다"),
      word("d2", "eat", "먹다"),
      word("d3", "see", "보다"),
      word("n1", "walk", "걷다"),
    ],
    rng: fixedRng,
  }

  it("alternates speak and word-bank for shadowing sentences", async () => {
    const { buildExercisesForStep } = await import("./exercise")
    const items = buildExercisesForStep(
      {
        id: "s1",
        kind: "shadowing",
        sentences: [
          { text: "I run fast", translation: "나는 빨리 달린다" },
          { text: "I eat rice", translation: "나는 밥을 먹는다" },
        ],
      },
      base,
    )
    expect(items.map((i) => i.type)).toEqual(["speak", "word-bank"])
  })

  it("turns srs-review into match-pair rounds", async () => {
    const { buildExercisesForStep } = await import("./exercise")
    const items = buildExercisesForStep({ id: "s2", kind: "srs-review" }, base)
    expect(items).toHaveLength(1)
    expect(items[0]?.type).toBe("match-pairs")
  })

  it("gives each new word an intro followed by a meaning quiz", async () => {
    const { buildExercisesForStep } = await import("./exercise")
    const items = buildExercisesForStep({ id: "s3", kind: "new-vocab", count: 1 }, base)
    expect(items.map((i) => i.type)).toEqual(["vocab-intro", "quiz"])
  })
})

describe("xp / combo", () => {
  it("gives full XP with capped combo bonus on first-try", () => {
    expect(xpFor(true, 0)).toBe(10)
    expect(xpFor(true, 3)).toBe(16)
    expect(xpFor(true, 99)).toBe(20)
  })

  it("gives reduced XP and resets combo after a miss", () => {
    expect(xpFor(false, 5)).toBe(5)
    expect(comboAfter(false, 5)).toBe(0)
    expect(comboAfter(true, 5)).toBe(6)
  })
})
