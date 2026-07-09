import type { AppData, AutomationLogEntry } from "../types"
import { localDateKey } from "./date"

export interface AutomationJob {
  id: string
  /** Whether this job should run given current app data and today's date key. */
  shouldRun: (data: AppData, dateKey: string) => boolean
  /** Perform the work. Return an optional human-readable result message. */
  run: (data: AppData, dateKey: string) => Promise<string | undefined>
}

/**
 * True if the given job already succeeded today (once-a-day guard).
 * Failed runs do NOT block retries on the same day.
 */
export function alreadyRanToday(
  log: AutomationLogEntry[],
  jobId: string,
  dateKey: string,
): boolean {
  return log.some((entry) => entry.jobId === jobId && entry.dateKey === dateKey && entry.ok)
}

export function shouldRunJob(
  job: AutomationJob,
  data: AppData,
  dateKey: string = localDateKey(),
): boolean {
  if (alreadyRanToday(data.automationLog, job.id, dateKey)) return false
  return job.shouldRun(data, dateKey)
}

export interface JobResult {
  entry: AutomationLogEntry
  /** Updated app data snapshot after this job (jobs may mutate via side effects). */
}

/**
 * Run every job whose shouldRun returns true, sequentially.
 * Persists log entries through the provided `appendLog` callback so partial
 * progress is kept even if a later job throws.
 */
export async function runAutomationJobs(
  jobs: AutomationJob[],
  data: AppData,
  appendLog: (entry: AutomationLogEntry) => void | Promise<void>,
  dateKey: string = localDateKey(),
): Promise<AutomationLogEntry[]> {
  const results: AutomationLogEntry[] = []
  let snapshot = data

  for (const job of jobs) {
    if (!shouldRunJob(job, snapshot, dateKey)) continue

    const ranAt = new Date().toISOString()
    try {
      const message = await job.run(snapshot, dateKey)
      const entry: AutomationLogEntry = {
        jobId: job.id,
        ranAt,
        dateKey,
        ok: true,
        ...(message ? { message } : {}),
      }
      results.push(entry)
      await appendLog(entry)
      // Reflect success in the in-memory view so later jobs see the guard.
      snapshot = { ...snapshot, automationLog: [...snapshot.automationLog, entry] }
    } catch (err) {
      const entry: AutomationLogEntry = {
        jobId: job.id,
        ranAt,
        dateKey,
        ok: false,
        message: err instanceof Error ? err.message : String(err),
      }
      results.push(entry)
      await appendLog(entry)
      snapshot = { ...snapshot, automationLog: [...snapshot.automationLog, entry] }
    }
  }

  return results
}

/** Cap stored automation log growth. */
export function trimAutomationLog(log: AutomationLogEntry[], max = 100): AutomationLogEntry[] {
  if (log.length <= max) return log
  return log.slice(log.length - max)
}
