import { describe, expect, it } from "vitest"
import type { Pattern } from "../data/patterns"
import { PATTERNS } from "../data/patterns"
import type { SessionStep } from "../types"
import { buildExercisesForStep, type ExerciseItem } from "./exercise"
import {
  buildPatternBlankItem,
  buildPatternCombineItems,
  buildPatternCreateItem,
  buildPatternExercises,
  buildPatternIntro,
  buildPatternMeaningQuiz,
  buildPatternSpeakItem,
  buildPatternWordBankItem,
  DEFAULT_PATTERN_BY_NUM,
} from "./patternExercise"
import { collectDistractorPool } from "./patternQuiz"

const fixedRng = () => 0.4
const p1: Pattern = PATTERNS[0] ?? { num: 1, title: "x", meaning: "y", examples: [] }
const p233: Pattern = PATTERNS[232] ?? { num: 233, title: "x", meaning: "y", examples: [] }

function newPatternsStep(patternIds: number[]): SessionStep {
  return { id: "np-0", kind: "new-patterns", patternIds }
}

function reviewStep(patternIds: number[]): SessionStep {
  return { id: "pr-0", kind: "pattern-review", patternIds }
}

function combineStep(patternIds: number[]): SessionStep {
  return { id: "pc-0", kind: "pattern-combine", patternIds }
}

describe("buildPatternIntro", () => {
  it("carries the full pattern for the intro card", () => {
    const item = buildPatternIntro(p1)
    expect(item.type).toBe("pattern-intro")
    if (item.type === "pattern-intro") {
      expect(item.pattern.num).toBe(p1.num)
      expect(item.pattern.title).toBe(p1.title)
      expect(item.pattern.meaning).toBe(p1.meaning)
      expect(item.pattern.examples.length).toBe(p1.examples.length)
    }
  })

  it("respects introExampleLimit", () => {
    const item = buildPatternIntro(p1, { introExampleLimit: 3 })
    if (item.type === "pattern-intro") {
      expect(item.pattern.examples).toHaveLength(3)
    }
  })
})

describe("buildPatternWordBankItem", () => {
  it("uses one of the pattern's example sentences", () => {
    const item = buildPatternWordBankItem(p1, [], fixedRng)
    expect(item.type).toBe("pattern-word-bank")
    if (item.type === "pattern-word-bank") {
      expect(item.patternNum).toBe(p1.num)
      const sentences = p1.examples.map((e) => e.en)
      expect(sentences).toContain(item.sentence)
      const ko = p1.examples.find((e) => e.en === item.sentence)?.ko
      expect(item.translation).toBe(ko)
    }
  })
})

describe("buildPatternBlankItem", () => {
  it("builds a 4-option multiple-choice quiz with a blanked prompt", () => {
    const pool = collectDistractorPool(p1.num, fixedRng, 20)
    const item = buildPatternBlankItem(p1, pool, {}, fixedRng)
    expect(item.type).toBe("pattern-blank")
    if (item.type === "pattern-blank") {
      expect(item.question.type).toBe("multiple-choice")
      expect(item.question.prompt).toContain("____")
      expect(item.question.options).toHaveLength(4)
      expect(item.question.options).toContain(item.question.answer)
    }
  })
})

describe("buildPatternCreateItem", () => {
  it("carries the pattern and a model example from its own examples", () => {
    const item = buildPatternCreateItem(p1, fixedRng)
    expect(item.type).toBe("pattern-create")
    if (item.type === "pattern-create") {
      expect(item.patternNum).toBe(p1.num)
      expect(item.pattern).toBe(p1)
      const en = p1.examples.map((e) => e.en)
      expect(en).toContain(item.model)
    }
  })
})

describe("buildPatternMeaningQuiz", () => {
  it("asks for the meaning of an example sentence with cross-pattern distractors", () => {
    const pool = PATTERNS.filter((p) => p.num !== p233.num)
    const q = buildPatternMeaningQuiz(p233, pool, fixedRng)
    expect(q.type).toBe("multiple-choice")
    expect(q.answer).toBe(p233.meaning)
    expect(q.options).toHaveLength(4)
    expect(q.options).toContain(p233.meaning)
    // Distractors are meanings of *other* patterns.
    const otherMeanings = new Set(pool.map((p) => p.meaning))
    for (const opt of q.options ?? []) {
      if (opt !== q.answer) expect(otherMeanings.has(opt)).toBe(true)
    }
  })
})

describe("buildPatternSpeakItem", () => {
  it("carries one of the pattern's example sentences with its translation", () => {
    const item = buildPatternSpeakItem(p1, fixedRng)
    expect(item.type).toBe("pattern-speak")
    if (item.type === "pattern-speak") {
      expect(item.patternNum).toBe(p1.num)
      const en = p1.examples.map((e) => e.en)
      expect(en).toContain(item.sentence)
      const ko = p1.examples.find((e) => e.en === item.sentence)?.ko
      expect(item.translation).toBe(ko)
    }
  })

  it("throws for a pattern with no examples (same contract as the other builders)", () => {
    const bare: Pattern = { num: 999, title: "패턴 없음", meaning: "무", examples: [] }
    expect(() => buildPatternSpeakItem(bare, fixedRng)).toThrow(/no examples/)
  })
})

describe("buildPatternCombineItems", () => {
  // Single-example patterns keep pickExample deterministic (rng-independent).
  const meet: Pattern = {
    num: 1,
    title: "만나다",
    meaning: "만나다",
    examples: [{ en: "Let's meet at the cafe.", ko: "카페에서 만나자." }],
  }
  const worried: Pattern = {
    num: 2,
    title: "걱정하다",
    meaning: "걱정하다",
    examples: [{ en: "I'm worried about the test.", ko: "시험이 걱정돼." }],
  }
  const cafe: Pattern = {
    num: 3,
    title: "카페",
    meaning: "카페",
    examples: [{ en: "The test is at the cafe.", ko: "시험은 카페에서 치러져." }],
  }

  function turnItems(items: ExerciseItem[]) {
    return items.filter(
      (i): i is Extract<ExerciseItem, { type: "pattern-dialogue-turn" }> =>
        i.type === "pattern-dialogue-turn",
    )
  }

  it("builds 3 dialogue turns (A → B → A) plus a recap for 3 patterns", () => {
    const items = buildPatternCombineItems([meet, worried, cafe], { rng: fixedRng })
    expect(items.map((i) => i.type)).toEqual([
      "pattern-dialogue-turn",
      "pattern-dialogue-turn",
      "pattern-dialogue-turn",
      "pattern-dialogue-recap",
    ])
    const turns = turnItems(items)
    expect(turns.map((t) => t.speaker)).toEqual(["A", "B", "A"])
  })

  it("orders turns so adjacent sentences share content words", () => {
    // cafe links meet↔cafe (score 1) and cafe↔test (score 1): the only
    // score-2 chain is meet → cafe → worried.
    const items = buildPatternCombineItems([meet, worried, cafe], { rng: fixedRng })
    const sentences = turnItems(items).map((t) => t.sentence)
    expect(sentences).toEqual([
      "Let's meet at the cafe.",
      "The test is at the cafe.",
      "I'm worried about the test.",
    ])
  })

  it("carries the pattern number, title, sentence and translation per turn", () => {
    const items = buildPatternCombineItems([meet, worried, cafe], { rng: fixedRng })
    const first = turnItems(items)[0]
    expect(first?.patternNum).toBe(1)
    expect(first?.patternTitle).toBe("만나다")
    expect(first?.sentence).toBe("Let's meet at the cafe.")
    expect(first?.translation).toBe("카페에서 만나자.")
  })

  it("bakes the other turns' sentences as distractors (never its own)", () => {
    const items = buildPatternCombineItems([meet, worried, cafe], { rng: fixedRng })
    const turns = turnItems(items)
    const sentences = turns.map((t) => t.sentence)
    for (const turn of turns) {
      expect(turn.distractors).toHaveLength(2)
      expect(turn.distractors).not.toContain(turn.sentence)
      for (const d of turn.distractors) expect(sentences).toContain(d)
    }
  })

  it("mirrors the ordered turns on the recap card", () => {
    const items = buildPatternCombineItems([meet, worried, cafe], { rng: fixedRng })
    const recap = items[3]
    const turns = turnItems(items)
    if (recap?.type === "pattern-dialogue-recap") {
      expect(recap.turns.map((t) => t.sentence)).toEqual(turns.map((t) => t.sentence))
      expect(recap.turns.map((t) => t.speaker)).toEqual(turns.map((t) => t.speaker))
      expect(recap.turns.map((t) => t.patternNum)).toEqual(turns.map((t) => t.patternNum))
      expect(recap.turns.map((t) => t.patternTitle)).toEqual(turns.map((t) => t.patternTitle))
      expect(recap.turns.map((t) => t.translation)).toEqual(turns.map((t) => t.translation))
    }
  })

  it("returns an empty queue for fewer than 3 patterns", () => {
    expect(buildPatternCombineItems([meet, worried], { rng: fixedRng })).toEqual([])
  })
})

describe("buildPatternExercises", () => {
  it("assembles intro → speak → word-bank → blank → create per new pattern in order", () => {
    const items = buildPatternExercises(newPatternsStep([1, 2]), { rng: fixedRng })
    expect(items.map((i) => i.type)).toEqual([
      "pattern-intro",
      "pattern-speak",
      "pattern-word-bank",
      "pattern-blank",
      "pattern-create",
      "pattern-intro",
      "pattern-speak",
      "pattern-word-bank",
      "pattern-blank",
      "pattern-create",
    ])
    expect(items[0]?.type === "pattern-intro" && items[0].pattern.num).toBe(1)
    expect(items[4]?.type === "pattern-create" && items[4].patternNum).toBe(1)
    expect(items[5]?.type === "pattern-intro" && items[5].pattern.num).toBe(2)
    expect(items[9]?.type === "pattern-create" && items[9].patternNum).toBe(2)
  })

  it("skips unknown pattern numbers", () => {
    const items = buildPatternExercises(newPatternsStep([999, 1]), { rng: fixedRng })
    expect(items).toHaveLength(5)
  })

  it("builds one meaning quiz per due pattern for review steps", () => {
    const items = buildPatternExercises(reviewStep([1, 2]), { rng: fixedRng })
    expect(items.map((i) => i.type)).toEqual(["pattern-meaning", "pattern-meaning"])
    if (items[0]?.type === "pattern-meaning") {
      expect(items[0].patternNum).toBe(1)
      expect(items[0].question.answer).toBe(PATTERNS[0]?.meaning)
    }
  })

  it("builds dialogue turns + recap for combine steps", () => {
    const items = buildPatternExercises(combineStep([1, 2, 3]), { rng: fixedRng })
    expect(items.map((i) => i.type)).toEqual([
      "pattern-dialogue-turn",
      "pattern-dialogue-turn",
      "pattern-dialogue-turn",
      "pattern-dialogue-recap",
    ])
  })

  it("returns empty for empty pattern lists and non-pattern steps", () => {
    expect(buildPatternExercises(newPatternsStep([]), { rng: fixedRng })).toEqual([])
    expect(buildPatternExercises(reviewStep([]), { rng: fixedRng })).toEqual([])
    const other: SessionStep = { id: "x", kind: "srs-review" }
    expect(buildPatternExercises(other, { rng: fixedRng })).toEqual([])
  })

  it("uses the provided patternByNum map", () => {
    const byNum = new Map<number, Pattern>([[1, p233]])
    const items = buildPatternExercises(newPatternsStep([1]), {
      rng: fixedRng,
      patternByNum: byNum,
    })
    expect(items[0]?.type === "pattern-intro" && items[0].pattern.num).toBe(233)
  })
})

describe("buildExercisesForStep routing", () => {
  const base = {
    dueQueue: [],
    newQueue: [],
    vocabPool: [],
    rng: fixedRng,
  }

  it("routes new-patterns steps to the pattern curriculum", () => {
    const items = buildExercisesForStep(newPatternsStep([1]), base)
    expect(items.map((i) => i.type)).toEqual([
      "pattern-intro",
      "pattern-speak",
      "pattern-word-bank",
      "pattern-blank",
      "pattern-create",
    ])
  })

  it("routes pattern-review steps to meaning quizzes", () => {
    const items = buildExercisesForStep(reviewStep([1, 2]), base)
    expect(items.map((i) => i.type)).toEqual(["pattern-meaning", "pattern-meaning"])
  })

  it("routes pattern-combine steps to the dialogue builder", () => {
    const items = buildExercisesForStep(combineStep([1, 2, 3]), base)
    expect(items.map((i) => i.type)).toEqual([
      "pattern-dialogue-turn",
      "pattern-dialogue-turn",
      "pattern-dialogue-turn",
      "pattern-dialogue-recap",
    ])
  })

  it("defaults to the 233 dataset when no patternByNum is passed", () => {
    expect(DEFAULT_PATTERN_BY_NUM.size).toBe(233)
    expect(DEFAULT_PATTERN_BY_NUM.get(233)?.title).toBe(p233.title)
  })
})
