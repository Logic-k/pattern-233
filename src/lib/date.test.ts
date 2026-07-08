import { describe, expect, it } from "vitest"
import { localDateKey } from "./date"

describe("localDateKey", () => {
  it("formats a date as local YYYY-MM-DD with zero padding", () => {
    const date = new Date(2026, 0, 5, 12, 0, 0) // 2026-01-05 local
    expect(localDateKey(date)).toBe("2026-01-05")
  })

  it("uses the local calendar day, not the UTC day", () => {
    // 2026-07-09 01:30 in KST (UTC+9) is still 2026-07-08 in UTC.
    // Construct a moment that is local midnight-ish and assert the local day.
    const date = new Date(2026, 6, 9, 1, 30, 0) // local 2026-07-09 01:30
    expect(localDateKey(date)).toBe("2026-07-09")
    // Sanity: the UTC-based slice could disagree depending on the runner's TZ,
    // so we only assert the local contract here.
  })

  it("defaults to the current date", () => {
    const now = new Date()
    expect(localDateKey()).toBe(localDateKey(now))
  })
})
