import { describe, expect, it, vi } from "vitest"
import { type AppData, type AutomationLogEntry, DEFAULT_APP_DATA } from "../types"
import {
  type AutomationJob,
  alreadyRanToday,
  runAutomationJobs,
  shouldRunJob,
  trimAutomationLog,
} from "./automation"

function baseData(overrides: Partial<AppData> = {}): AppData {
  return { ...DEFAULT_APP_DATA, ...overrides }
}

describe("alreadyRanToday", () => {
  it("returns true only for successful same-day runs", () => {
    const log: AutomationLogEntry[] = [
      { jobId: "dailySession", ranAt: "t1", dateKey: "2026-07-09", ok: false },
      { jobId: "dailySession", ranAt: "t2", dateKey: "2026-07-09", ok: true },
    ]
    expect(alreadyRanToday(log, "dailySession", "2026-07-09")).toBe(true)
    expect(alreadyRanToday(log, "vocabTopUp", "2026-07-09")).toBe(false)
    expect(alreadyRanToday(log, "dailySession", "2026-07-08")).toBe(false)
  })
})

describe("shouldRunJob", () => {
  it("skips when already succeeded today", () => {
    const job: AutomationJob = {
      id: "dailySession",
      shouldRun: () => true,
      run: async () => {},
    }
    const data = baseData({
      automationLog: [{ jobId: "dailySession", ranAt: "t", dateKey: "2026-07-09", ok: true }],
    })
    expect(shouldRunJob(job, data, "2026-07-09")).toBe(false)
  })

  it("allows retry after a failed run", () => {
    const job: AutomationJob = {
      id: "dailySession",
      shouldRun: () => true,
      run: async () => {},
    }
    const data = baseData({
      automationLog: [{ jobId: "dailySession", ranAt: "t", dateKey: "2026-07-09", ok: false }],
    })
    expect(shouldRunJob(job, data, "2026-07-09")).toBe(true)
  })
})

describe("runAutomationJobs", () => {
  it("runs eligible jobs sequentially and records log entries", async () => {
    const order: string[] = []
    const jobs: AutomationJob[] = [
      {
        id: "a",
        shouldRun: () => true,
        run: async () => {
          order.push("a")
          return "ok-a"
        },
      },
      {
        id: "b",
        shouldRun: () => true,
        run: async () => {
          order.push("b")
        },
      },
      {
        id: "c",
        shouldRun: () => false,
        run: async () => {
          order.push("c")
        },
      },
    ]
    const appendLog = vi.fn()
    const results = await runAutomationJobs(jobs, baseData(), appendLog, "2026-07-09")
    expect(order).toEqual(["a", "b"])
    expect(results).toHaveLength(2)
    expect(results[0]).toMatchObject({ jobId: "a", ok: true, message: "ok-a" })
    expect(appendLog).toHaveBeenCalledTimes(2)
  })

  it("records failure without aborting later jobs", async () => {
    const jobs: AutomationJob[] = [
      {
        id: "fail",
        shouldRun: () => true,
        run: async () => {
          throw new Error("boom")
        },
      },
      {
        id: "ok",
        shouldRun: () => true,
        run: async () => "fine",
      },
    ]
    const results = await runAutomationJobs(jobs, baseData(), () => {}, "2026-07-09")
    expect(results[0]).toMatchObject({ jobId: "fail", ok: false, message: "boom" })
    expect(results[1]).toMatchObject({ jobId: "ok", ok: true })
  })
})

describe("trimAutomationLog", () => {
  it("keeps the most recent entries", () => {
    const log = Array.from({ length: 5 }, (_, i) => ({
      jobId: `j${i}`,
      ranAt: String(i),
      dateKey: "2026-07-09",
      ok: true,
    }))
    expect(trimAutomationLog(log, 3).map((e) => e.jobId)).toEqual(["j2", "j3", "j4"])
  })
})
