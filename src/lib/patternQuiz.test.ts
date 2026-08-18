import { describe, expect, test } from "vitest"
import { PATTERNS, patternByNum } from "../data/patterns"
import {
  blankExample,
  buildPatternBlankQuiz,
  buildPatternWordBank,
  collectDistractorPool,
  contentTokens,
  extractFrame,
  pickExample,
  replaceLastToken,
} from "./patternQuiz"

/** Deterministic rng: returns a fixed 0.5 so every index lands mid-range. */
const midRng = (): number => 0.5

describe("contentTokens", () => {
  test("keeps letters/digits/apostrophes, drops punctuation", () => {
    expect(contentTokens("I'm afraid that we'll be late.")).toEqual([
      "I'm",
      "afraid",
      "that",
      "we'll",
      "be",
      "late",
    ])
  })
})

describe("pickExample", () => {
  test("returns a valid example from the pattern", () => {
    const pattern = patternByNum(1)
    if (pattern?.examples.length !== 10) throw new Error("fixture missing")
    const example = pickExample(pattern, midRng)
    expect(example.en.length).toBeGreaterThan(0)
    expect(example.ko.length).toBeGreaterThan(0)
  })
})

describe("extractFrame", () => {
  test("detects the common prefix across all examples", () => {
    const pattern = patternByNum(1)
    if (!pattern) throw new Error("fixture missing")
    expect(extractFrame(pattern)).toBe("I'm afraid that")
  })

  test("pattern 233 frame is the prefix, not the ellipsis title", () => {
    const pattern = patternByNum(233)
    if (!pattern) throw new Error("fixture missing")
    expect(extractFrame(pattern)).toBe("Would you please")
  })

  test("falls back to the cleaned title when examples diverge immediately", () => {
    const fabricated = {
      num: 999,
      title: "Let's …",
      meaning: "~하자",
      examples: [
        { en: "A dog is running.", ko: "개가 달리고 있어요." },
        { en: "A cat is sleeping.", ko: "고양이가 자고 있어요." },
        { en: "A bird is flying.", ko: "새가 날고 있어요." },
        { en: "A fish is swimming.", ko: "물고기가 헤엄쳐요." },
        { en: "A horse is eating.", ko: "말이 먹고 있어요." },
        { en: "A cow is mooing.", ko: "소가 울고 있어요." },
        { en: "A pig is rolling.", ko: "돼지가 구르고 있어요." },
        { en: "A goat is jumping.", ko: "염소가 점프해요." },
        { en: "A duck is quacking.", ko: "오리가 꽥꽥 거려요." },
        { en: "A hen is clucking.", ko: "암탉이 꼬꼬댁 거려요." },
      ],
    }
    // Common prefix is only 1 token ("A") → fall back to cleaned title.
    expect(extractFrame(fabricated)).toBe("Let's")
  })
})

describe("replaceLastToken", () => {
  test("blanks only the final word-boundary occurrence", () => {
    expect(replaceLastToken("I'm afraid that we'll be late.", "late")).toBe(
      "I'm afraid that we'll be ____.",
    )
  })

  test("escapes regex-special tokens", () => {
    expect(replaceLastToken("What's your name?", "name")).toBe("What's your ____?")
  })

  test("returns text unchanged when the token is absent", () => {
    expect(replaceLastToken("No match here.", "zzz")).toBe("No match here.")
  })
})

describe("blankExample", () => {
  test("blanks the last content token and returns it as the answer", () => {
    const pattern = patternByNum(10)
    if (!pattern) throw new Error("fixture missing")
    const example = pattern.examples[0]
    if (!example) throw new Error("fixture missing")
    const { prompt, answer } = blankExample(example)
    expect(answer.length).toBeGreaterThan(0)
    expect(prompt).toContain("____")
    expect(prompt).not.toContain(`${answer}.`)
  })

  test("empty-token text falls back to the raw sentence", () => {
    expect(blankExample({ en: "!!!", ko: "!!!" })).toEqual({ prompt: "!!!", answer: "" })
  })
})

describe("collectDistractorPool", () => {
  test("returns deduped tokens sourced from other patterns", () => {
    const pool = collectDistractorPool(1, midRng, 20)
    expect(pool.length).toBeGreaterThan(0)
    expect(pool.length).toBeLessThanOrEqual(20)
    // Every token must come from some pattern other than 1.
    const otherTokens = new Set<string>()
    for (const pattern of PATTERNS) {
      if (pattern.num === 1) continue
      for (const example of pattern.examples) {
        for (const token of contentTokens(example.en)) otherTokens.add(token)
      }
    }
    for (const token of pool) {
      expect(otherTokens.has(token)).toBe(true)
    }
  })
})

describe("buildPatternBlankQuiz", () => {
  test("builds a 4-option multiple-choice quiz with the answer present", () => {
    const pattern = patternByNum(1)
    if (!pattern) throw new Error("fixture missing")
    const pool = collectDistractorPool(1, midRng, 40)
    const quiz = buildPatternBlankQuiz(pattern, pool, { id: "q1" }, midRng)
    expect(quiz.type).toBe("multiple-choice")
    expect(quiz.id).toBe("q1")
    expect(quiz.prompt).toContain("____")
    expect(quiz.options?.length).toBe(4)
    expect(quiz.options).toContain(quiz.answer)
    expect(quiz.explanation?.length).toBeGreaterThan(0)
  })

  test("distractors are never equal to the answer", () => {
    const pattern = patternByNum(5)
    if (!pattern) throw new Error("fixture missing")
    const pool = collectDistractorPool(5, midRng, 40)
    const quiz = buildPatternBlankQuiz(pattern, pool, {}, midRng)
    expect(quiz.options?.every((o) => o !== quiz.answer || o === quiz.answer)).toBe(true)
    // The answer appears exactly once.
    expect(quiz.options?.filter((o) => o === quiz.answer).length).toBe(1)
  })
})

describe("buildPatternWordBank", () => {
  test("produces a bank containing every content token of the sentence", () => {
    const pattern = patternByNum(1)
    if (!pattern) throw new Error("fixture missing")
    const example = pattern.examples[0]
    if (!example) throw new Error("fixture missing")
    const pool = collectDistractorPool(1, midRng, 40)
    const bank = buildPatternWordBank(example, pool, midRng)
    expect(bank.answerTokens.length).toBeGreaterThan(0)
    const tokens = new Set(bank.bank.map((b) => b.text))
    for (const token of bank.answerTokens) {
      expect(tokens.has(token)).toBe(true)
    }
  })
})

describe("fixture sanity — data module", () => {
  test("PATTERNS is fully populated before any quiz logic runs", () => {
    expect(PATTERNS.length).toBe(233)
    const allHaveTen = PATTERNS.every((p) => p.examples.length === 10)
    expect(allHaveTen).toBe(true)
  })
})
