/**
 * Helpers for turning a model's text response into JSON.
 *
 * Models frequently wrap JSON in ```json fences or add a sentence of preamble,
 * and occasionally emit malformed JSON. `parseModelJson` strips the common
 * wrappers and parses; `parseModelJsonWithRepair` adds a single "return valid
 * JSON only" retry so one bad generation doesn't hard-fail a feature.
 */

/** Remove a leading/trailing Markdown code fence (```json ... ```), if present. */
export function stripCodeFences(raw: string): string {
  const trimmed = raw.trim()
  const fence = /^```(?:json|javascript|js)?\s*\n?([\s\S]*?)\n?```$/i
  const match = trimmed.match(fence)
  return match?.[1] !== undefined ? match[1].trim() : trimmed
}

/**
 * Slice out the outermost JSON value from surrounding prose by taking the span
 * between the first opening bracket/brace and the matching last one.
 */
export function extractJsonSlice(raw: string): string {
  const text = stripCodeFences(raw)
  const firstArray = text.indexOf("[")
  const firstObject = text.indexOf("{")
  const candidates = [firstArray, firstObject].filter((i) => i >= 0)
  if (candidates.length === 0) return text
  const start = Math.min(...candidates)
  const closer = text[start] === "[" ? "]" : "}"
  const end = text.lastIndexOf(closer)
  if (end <= start) return text
  return text.slice(start, end + 1)
}

/** Strip wrappers and parse. Throws a descriptive error on failure. */
export function parseModelJson<T>(raw: string): T {
  const slice = extractJsonSlice(raw)
  try {
    return JSON.parse(slice) as T
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err)
    throw new Error(`모델 응답을 JSON으로 해석하지 못했습니다: ${reason}`)
  }
}

/**
 * Parse `raw`; if it fails, call `repair` once to get a fresh response and try
 * again. `repair` should re-ask the model for JSON-only output. If the second
 * attempt also fails, the repair error is thrown.
 */
export async function parseModelJsonWithRepair<T>(
  raw: string,
  repair: () => Promise<string>,
): Promise<T> {
  try {
    return parseModelJson<T>(raw)
  } catch {
    const repaired = await repair()
    return parseModelJson<T>(repaired)
  }
}
