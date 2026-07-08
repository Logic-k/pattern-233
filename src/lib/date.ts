/**
 * Local-timezone date key (YYYY-MM-DD).
 *
 * `Date.toISOString().slice(0, 10)` returns the **UTC** date, so before ~09:00
 * KST it reports yesterday. Every date-keyed feature (session lookup, streak,
 * automation once-a-day guard) must agree on the *local* calendar day, so all
 * of them go through this helper.
 */
export function localDateKey(date: Date = new Date()): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}
