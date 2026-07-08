import type { JSX } from "react"

function renderInline(text: string, keyPrefix: string): (string | JSX.Element)[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g)
  return parts.map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      // biome-ignore lint/suspicious/noArrayIndexKey: static generated text, order never reshuffles
      return <strong key={`${keyPrefix}-${index}`}>{part.slice(2, -2)}</strong>
    }
    return part
  })
}

export function MarkdownView({ text }: { text: string }): JSX.Element {
  const lines = text.split("\n")
  const blocks: JSX.Element[] = []
  let listBuffer: string[] = []

  function flushList(key: string) {
    if (listBuffer.length === 0) return
    blocks.push(
      <ul key={key} className="md-list">
        {listBuffer.map((item, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: static generated text, order never reshuffles
          <li key={`${key}-${index}`}>{renderInline(item, key)}</li>
        ))}
      </ul>,
    )
    listBuffer = []
  }

  lines.forEach((line, index) => {
    const key = `b-${index}`
    const trimmed = line.trim()

    if (trimmed.startsWith("### ")) {
      flushList(key)
      blocks.push(<h4 key={key}>{renderInline(trimmed.slice(4), key)}</h4>)
    } else if (trimmed.startsWith("## ")) {
      flushList(key)
      blocks.push(<h3 key={key}>{renderInline(trimmed.slice(3), key)}</h3>)
    } else if (trimmed.startsWith("# ")) {
      flushList(key)
      blocks.push(<h2 key={key}>{renderInline(trimmed.slice(2), key)}</h2>)
    } else if (/^[-*]\s+/.test(trimmed)) {
      listBuffer.push(trimmed.replace(/^[-*]\s+/, ""))
    } else if (/^\d+\.\s+/.test(trimmed)) {
      listBuffer.push(trimmed.replace(/^\d+\.\s+/, ""))
    } else if (trimmed.length === 0) {
      flushList(key)
    } else {
      flushList(key)
      blocks.push(<p key={key}>{renderInline(trimmed, key)}</p>)
    }
  })
  flushList("tail")

  return <div className="markdown">{blocks}</div>
}
