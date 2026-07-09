/**
 * Helpers for turning a model's text response into JSON.
 *
 * Models frequently wrap JSON in ```json fences, add preamble, use smart quotes,
 * leave trailing commas, or get cut off mid-object. `parseModelJson` sanitizes
 * the common cases; `parseModelJsonWithRepair` adds a model retry for the rest.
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

/** Normalize curly quotes and other characters that break JSON.parse. */
export function normalizeJsonText(text: string): string {
  return text
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/\u00A0/g, " ")
    .replace(/,\s*([\]}])/g, "$1") // trailing commas
}

/**
 * If the model was truncated mid-JSON, close open strings/brackets so a partial
 * array/object can still parse (best-effort — may drop the last incomplete item).
 */
export function repairTruncatedJson(text: string): string {
  let s = text.trim()
  // Drop a trailing incomplete key/value fragment after the last complete comma/bracket.
  // e.g. `..., {"title": "foo`  → trim back to previous complete element.
  const lastSafe = Math.max(s.lastIndexOf("},"), s.lastIndexOf("],"), s.lastIndexOf("}"))
  if (lastSafe > 0 && !isBalancedJson(s)) {
    // Prefer cutting at last complete object in an array.
    const lastObjEnd = s.lastIndexOf("}")
    if (lastObjEnd > 0) {
      const candidate = s.slice(0, lastObjEnd + 1)
      s = candidate
    }
  }

  // Close an open string if we're mid-quote.
  let inString = false
  let escaped = false
  for (const ch of s) {
    if (escaped) {
      escaped = false
      continue
    }
    if (ch === "\\") {
      escaped = true
      continue
    }
    if (ch === '"') inString = !inString
  }
  if (inString) s += '"'

  // Remove trailing comma before we close.
  s = s.replace(/,\s*$/, "")

  const stack: string[] = []
  inString = false
  escaped = false
  for (const ch of s) {
    if (escaped) {
      escaped = false
      continue
    }
    if (ch === "\\") {
      escaped = true
      continue
    }
    if (ch === '"') {
      inString = !inString
      continue
    }
    if (inString) continue
    if (ch === "{" || ch === "[") stack.push(ch)
    else if (ch === "}" || ch === "]") stack.pop()
  }
  while (stack.length > 0) {
    const open = stack.pop()
    s += open === "{" ? "}" : "]"
  }
  return s
}

function isBalancedJson(text: string): boolean {
  let depth = 0
  let inString = false
  let escaped = false
  for (const ch of text) {
    if (escaped) {
      escaped = false
      continue
    }
    if (ch === "\\") {
      escaped = true
      continue
    }
    if (ch === '"') {
      inString = !inString
      continue
    }
    if (inString) continue
    if (ch === "{" || ch === "[") depth += 1
    else if (ch === "}" || ch === "]") depth -= 1
  }
  return depth === 0 && !inString
}

/** Try JSON.parse with progressive sanitization. */
export function tryParseJson<T>(raw: string): T {
  const slice = extractJsonSlice(raw)
  const attempts = [
    slice,
    normalizeJsonText(slice),
    repairTruncatedJson(normalizeJsonText(slice)),
    repairTruncatedJson(normalizeJsonText(extractJsonSlice(raw))),
  ]
  let lastError: unknown
  for (const attempt of attempts) {
    try {
      return JSON.parse(attempt) as T
    } catch (err) {
      lastError = err
    }
  }
  const reason = lastError instanceof Error ? lastError.message : String(lastError)
  throw new Error(`모델 응답을 JSON으로 해석하지 못했습니다: ${reason}`)
}

/** Strip wrappers and parse. Throws a descriptive error on failure. */
export function parseModelJson<T>(raw: string): T {
  return tryParseJson<T>(raw)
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
