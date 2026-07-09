import { describe, expect, it } from "vitest"
import {
  extractJsonSlice,
  normalizeJsonText,
  parseModelJson,
  parseModelJsonWithRepair,
  repairTruncatedJson,
  stripCodeFences,
} from "./json"

describe("stripCodeFences", () => {
  it("removes a ```json fence", () => {
    expect(stripCodeFences('```json\n[{"a":1}]\n```')).toBe('[{"a":1}]')
  })

  it("removes a bare ``` fence", () => {
    expect(stripCodeFences('```\n{"a":1}\n```')).toBe('{"a":1}')
  })

  it("leaves unfenced text untouched", () => {
    expect(stripCodeFences('[{"a":1}]')).toBe('[{"a":1}]')
  })
})

describe("extractJsonSlice", () => {
  it("pulls a JSON array out of surrounding prose", () => {
    const raw = '다음은 결과입니다:\n[{"word":"hi"}]\n감사합니다.'
    expect(extractJsonSlice(raw)).toBe('[{"word":"hi"}]')
  })

  it("prefers the earliest opening bracket for objects", () => {
    const raw = 'here { "a": 1 }'
    expect(extractJsonSlice(raw)).toBe('{ "a": 1 }')
  })
})

describe("normalizeJsonText", () => {
  it("strips trailing commas and smart quotes", () => {
    const raw = '{\n  "a": 1,\n  "b": “hello”,\n}'
    expect(JSON.parse(normalizeJsonText(raw))).toEqual({ a: 1, b: "hello" })
  })
})

describe("repairTruncatedJson", () => {
  it("closes a truncated array of objects", () => {
    const raw = '[{"title":"A","explanation":"x"},{"title":"B"'
    const fixed = repairTruncatedJson(raw)
    const parsed = JSON.parse(fixed) as unknown
    expect(Array.isArray(parsed)).toBe(true)
  })
})

describe("parseModelJson", () => {
  it("parses a fenced JSON array", () => {
    expect(parseModelJson('```json\n[{"word":"hi"}]\n```')).toEqual([{ word: "hi" }])
  })

  it("parses JSON preceded by prose", () => {
    expect(parseModelJson("결과: [1, 2, 3]")).toEqual([1, 2, 3])
  })

  it("recovers trailing-comma grammar-like payloads", () => {
    const raw = `[
      {
        "title": "Present",
        "explanation": "습관",
        "examples": ["I work",],
        "exercises": [
          {"type": "multiple-choice", "prompt": "I __", "options": ["a","b",], "answer": "a",}
        ],
      },
    ]`
    const parsed = parseModelJson<{ title: string; exercises: { answer: string }[] }[]>(raw)
    expect(parsed[0]?.title).toBe("Present")
    expect(parsed[0]?.exercises[0]?.answer).toBe("a")
  })

  it("throws a descriptive error on malformed JSON", () => {
    expect(() => parseModelJson("[{oops]")).toThrow(/JSON/)
  })
})

describe("parseModelJsonWithRepair", () => {
  it("returns the first parse when valid without calling repair", async () => {
    let called = false
    const result = await parseModelJsonWithRepair('[{"a":1}]', async () => {
      called = true
      return "[]"
    })
    expect(result).toEqual([{ a: 1 }])
    expect(called).toBe(false)
  })

  it("retries via repair when the first response is unparseable", async () => {
    const result = await parseModelJsonWithRepair<number[]>("not json at all", async () => "[9]")
    expect(result).toEqual([9])
  })

  it("throws when the repaired response is also invalid", async () => {
    await expect(parseModelJsonWithRepair("garbage", async () => "still garbage")).rejects.toThrow(
      /JSON/,
    )
  })
})
