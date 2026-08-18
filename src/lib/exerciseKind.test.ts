import { describe, expect, it } from "vitest"
import { INTRO_KINDS, INTRO_XP, kindFor, PRODUCTION_KINDS } from "./exerciseKind"

describe("kindFor", () => {
  it("classifies pattern-intro as intro", () => {
    expect(kindFor("pattern-intro")).toBe("intro")
  })

  it("classifies production kinds as production", () => {
    expect(kindFor("pattern-speak")).toBe("production")
    expect(kindFor("pattern-create")).toBe("production")
  })

  it("classifies every other kind as judged", () => {
    expect(kindFor("pattern-word-bank")).toBe("judged")
    expect(kindFor("pattern-blank")).toBe("judged")
    expect(kindFor("pattern-meaning")).toBe("judged")
    expect(kindFor("listening")).toBe("judged")
    expect(kindFor("shadowing")).toBe("judged")
  })
})

describe("kind constants", () => {
  it("exposes intro XP for session accounting", () => {
    expect(INTRO_XP).toBe(5)
  })

  it("keeps intro and production sets apart", () => {
    expect(INTRO_KINDS.has("pattern-intro")).toBe(true)
    expect(PRODUCTION_KINDS.has("pattern-intro")).toBe(false)
    expect(PRODUCTION_KINDS.has("pattern-speak")).toBe(true)
    expect(PRODUCTION_KINDS.has("pattern-create")).toBe(true)
  })
})
