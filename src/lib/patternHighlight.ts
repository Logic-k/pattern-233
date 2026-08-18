/**
 * Visual marking helper for the MD's recommended method: "각 예문에서 바뀌는
 * 부분을 표시합니다". Splits an example sentence into the pattern's fixed
 * core (the title, minus trailing ellipsis/tilde/question mark) and the
 * varying part that follows. Pure and unit-testable.
 */

export interface PatternExampleSplit {
  /** Fixed pattern core, verbatim from the example (original casing). */
  core: string
  /** The varying remainder of the example sentence. */
  change: string
}

/**
 * Expand parenthesized options to their contents ("(that)" → "that") so
 * titles like "I'm glad (that)..." match examples like "I'm glad that I met
 * you.".
 */
function expandParens(title: string): string {
  return title.replace(/\(([^)]*)\)/g, "$1")
}

/** Strip trailing ellipsis/tilde/question marks and collapse whitespace. */
export function normalizePatternCore(title: string): string {
  return expandParens(title)
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.…~?]+$/g, "")
}

/**
 * Split `example` on the pattern's fixed core. Returns null when the core
 * can't be matched as a case-insensitive prefix (or the example is just the
 * core itself) — the caller then renders the example unhighlighted.
 */
export function splitPatternExample(title: string, example: string): PatternExampleSplit | null {
  const core = normalizePatternCore(title)
  if (!core) return null
  const exampleLower = example.toLowerCase()
  if (!exampleLower.startsWith(core.toLowerCase())) return null
  const coreText = example.slice(0, core.length)
  // Keep the original spacing: the source sentence has a space between the
  // core and the varying part ("I'm afraid that we'll be late."). Attach the
  // leading whitespace to the core so the two spans render as one readable
  // sentence instead of a glued "thatwe'll".
  const rest = example.slice(core.length)
  const leadSpace = rest.match(/^\s+/)?.[0] ?? ""
  const changeRaw = rest.slice(leadSpace.length).trimEnd()
  // A change of only trailing punctuation (e.g. "I'm glad that.") is not a
  // real variation — treat it as core-only so the caller renders it plain.
  if (!changeRaw.replace(/[.!?…]+$/g, "")) return null
  return { core: coreText + leadSpace, change: changeRaw }
}
