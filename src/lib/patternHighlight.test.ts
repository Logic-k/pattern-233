import { describe, expect, it } from "vitest"
import { normalizePatternCore, splitPatternExample } from "./patternHighlight"

describe("normalizePatternCore", () => {
  it("expands parenthesized options", () => {
    expect(normalizePatternCore("I'm glad (that)...")).toBe("I'm glad that")
  })

  it("strips trailing ellipsis, tilde and question marks", () => {
    expect(normalizePatternCore("What do you think?")).toBe("What do you think")
    expect(normalizePatternCore("It's up to you~")).toBe("It's up to you")
  })

  it("collapses whitespace and trims", () => {
    expect(normalizePatternCore("  I  was   about to... ")).toBe("I was about to")
  })

  it("returns an empty string for an empty title", () => {
    expect(normalizePatternCore("...")).toBe("")
  })
})

describe("splitPatternExample", () => {
  it("splits a matching example into core and change, keeping the inter-word space", () => {
    const split = splitPatternExample("I'm glad (that)...", "I'm glad that I met you.")
    expect(split).toEqual({ core: "I'm glad that ", change: "I met you." })
  })

  it("returns null when the example does not start with the core", () => {
    expect(splitPatternExample("I'm glad (that)...", "That made me happy.")).toBeNull()
  })

  it("returns null when the example is only the core", () => {
    expect(splitPatternExample("I'm glad (that)...", "I'm glad that.")).toBeNull()
  })

  it("returns null for an empty/meaningless title", () => {
    expect(splitPatternExample("...", "Anything works here.")).toBeNull()
  })

  it("preserves the original casing of the core text", () => {
    const split = splitPatternExample("I'm Fine...", "I'm fine, thank you.")
    expect(split?.core).toBe("I'm fine")
  })
})
