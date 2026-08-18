import { useMemo, useState } from "react"
import { PATTERNS, type Pattern } from "../data/patterns"
import { patternStats } from "../lib/pattern"
import type { AppData } from "../types"
import { SpeakerButton, useTts } from "./game"

type Filter = "all" | "new" | "learning" | "mastered" | "due"

const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "전체" },
  { key: "new", label: "새 패턴" },
  { key: "learning", label: "학습 중" },
  { key: "mastered", label: "숙달" },
  { key: "due", label: "복습 대기" },
]

/** Which state buckets a pattern falls into given its SRS state (undefined = never seen). */
function bucketFor(state: AppData["patternStates"][number] | undefined): Filter[] {
  if (!state) return ["new"]
  const buckets: Filter[] = []
  if (state.box >= 1 && state.box <= 2) buckets.push("learning")
  if (state.box >= 3) buckets.push("mastered")
  const due = new Date(state.nextReview).getTime() <= Date.now()
  if (due) buckets.push("due")
  return buckets
}

export function Patterns({ data }: { data: AppData }) {
  const [query, setQuery] = useState("")
  const [filter, setFilter] = useState<Filter>("all")
  const [selected, setSelected] = useState<number | null>(null)

  const tts = useTts(
    data.profile?.targetLanguage ?? "영어",
    data.audio,
    data.providers.openai.apiKey,
  )
  const stats = useMemo(() => patternStats(data.patternStates), [data.patternStates])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return PATTERNS.filter((p) => {
      if (q) {
        const haystack =
          `${p.title} ${p.meaning} ${p.examples.map((e) => `${e.en} ${e.ko}`).join(" ")}`.toLowerCase()
        if (!haystack.includes(q)) return false
      }
      if (filter === "all") return true
      return bucketFor(data.patternStates[p.num]).includes(filter)
    })
  }, [query, filter, data.patternStates])

  const detail: Pattern | null =
    selected !== null ? (PATTERNS.find((p) => p.num === selected) ?? null) : null

  return (
    <div className="screen">
      <h1>패턴 233</h1>
      <p className="subtitle">
        영어회화 핵심 패턴 233개. {stats.introduced}개 학습 · {stats.mastered}개 숙달 · {stats.due}
        개 복습 대기
      </p>

      <div className="pattern-toolbar">
        <input
          className="pattern-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="패턴·의미·예문 검색 (예: afraid, 불가능)"
        />
        <div className="chip-row">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              className={filter === f.key ? "chip active" : "chip"}
              onClick={() => setFilter(f.key)}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <p className="pattern-count-hint">{filtered.length}개 패턴</p>

      <div className="pattern-grid">
        {filtered.map((p) => {
          const state = data.patternStates[p.num]
          const badges = bucketFor(state)
          return (
            <button
              key={p.num}
              type="button"
              className={selected === p.num ? "pattern-card active" : "pattern-card"}
              onClick={() => setSelected(p.num === selected ? null : p.num)}
            >
              <span className="pattern-num">#{p.num}</span>
              <span className="pattern-card-title">{p.title}</span>
              <span className="pattern-card-meaning">{p.meaning}</span>
              <span className="pattern-badges">
                {badges.map((b) => (
                  <span key={b} className={`pattern-badge ${b}`}>
                    {FILTERS.find((f) => f.key === b)?.label ?? b}
                  </span>
                ))}
              </span>
            </button>
          )
        })}
      </div>

      {detail && (
        <div className="pattern-detail">
          <div className="pattern-detail-head">
            <div>
              <h2>
                #{detail.num} · {detail.title}
              </h2>
              <p className="pattern-detail-meaning">{detail.meaning}</p>
            </div>
            <SpeakerButton tts={tts} text={detail.title} size="small" />
          </div>
          <div className="pattern-examples">
            {detail.examples.map((ex) => (
              <div className="pattern-example-row" key={ex.en}>
                <SpeakerButton tts={tts} text={ex.en} size="small" />
                <div>
                  <p className="pattern-example-en">{ex.en}</p>
                  <p className="pattern-example-ko">{ex.ko}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
