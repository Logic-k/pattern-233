import { describe, expect, it } from "vitest"
import {
  gradeDictation,
  guessBcp47,
  missingVoiceHint,
  normalizeSpeechText,
  pickVoice,
} from "./audio"

describe("guessBcp47", () => {
  it("maps Korean language names", () => {
    expect(guessBcp47("영어")).toBe("en-US")
    expect(guessBcp47("일본어")).toBe("ja-JP")
    expect(guessBcp47("스페인어")).toBe("es-ES")
  })

  it("accepts English names case-insensitively", () => {
    expect(guessBcp47("English")).toBe("en-US")
    expect(guessBcp47("FRENCH")).toBe("fr-FR")
  })

  it("passes through BCP-47 tags and short codes via the map", () => {
    expect(guessBcp47("en-GB")).toBe("en-GB")
    expect(guessBcp47("ja")).toBe("ja-JP")
  })

  it("defaults unknown languages to en-US", () => {
    expect(guessBcp47("클링온어")).toBe("en-US")
  })
})

describe("normalizeSpeechText", () => {
  it("lowercases and strips punctuation", () => {
    expect(normalizeSpeechText("  Hello, World! ")).toBe("hello world")
  })
})

describe("gradeDictation", () => {
  it("scores exact matches as 5", () => {
    expect(gradeDictation("How are you?", "how are you")).toBe(5)
  })

  it("scores empty attempt as 1", () => {
    expect(gradeDictation("hello", "")).toBe(1)
  })

  it("scores partial token overlap between 1 and 5", () => {
    const score = gradeDictation("I would like a coffee please", "I like coffee")
    expect(score).toBeGreaterThanOrEqual(1)
    expect(score).toBeLessThanOrEqual(5)
    expect(score).toBeGreaterThan(1)
  })

  it("is lenient when one string contains the other", () => {
    expect(gradeDictation("hello there", "hello")).toBeGreaterThanOrEqual(3)
  })
})

describe("pickVoice", () => {
  const voices = [
    { lang: "en-US", name: "A", voiceURI: "a" },
    { lang: "ja-JP", name: "B", voiceURI: "b" },
    { lang: "en-GB", name: "C", voiceURI: "c" },
  ] as SpeechSynthesisVoice[]

  it("prefers exact lang match", () => {
    expect(pickVoice("ja-JP", voices)?.voiceURI).toBe("b")
  })

  it("falls back to language prefix", () => {
    expect(pickVoice("en-AU", voices)?.lang).toMatch(/^en/)
  })

  it("returns null for empty list", () => {
    expect(pickVoice("en-US", [])).toBeNull()
  })
})

describe("missingVoiceHint", () => {
  it("warns when no voices are installed", () => {
    expect(missingVoiceHint("en-US", [])).toMatch(/음성/)
  })

  it("warns when target language is missing", () => {
    const voices = [{ lang: "en-US", name: "A", voiceURI: "a" }] as SpeechSynthesisVoice[]
    expect(missingVoiceHint("ja-JP", voices)).toMatch(/ja-JP/)
  })

  it("returns null when a matching voice exists", () => {
    const voices = [{ lang: "ja-JP", name: "B", voiceURI: "b" }] as SpeechSynthesisVoice[]
    expect(missingVoiceHint("ja-JP", voices)).toBeNull()
  })
})
