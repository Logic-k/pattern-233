import type { GeneratedDoc } from "../types"
import { MarkdownView } from "./MarkdownView"

export function GeneratedPanel({
  doc,
  loading,
  error,
  onGenerate,
  generateLabel,
  emptyHint,
}: {
  doc: GeneratedDoc | null
  loading: boolean
  error: string | null
  onGenerate: () => void
  generateLabel: string
  emptyHint: string
}) {
  return (
    <div className="generated-panel">
      <div className="generated-panel-actions">
        <button type="button" onClick={onGenerate} disabled={loading}>
          {loading ? "생성 중..." : generateLabel}
        </button>
        {doc && (
          <span className="generated-at">
            마지막 생성: {new Date(doc.generatedAt).toLocaleString("ko-KR")}
          </span>
        )}
      </div>
      {error && <div className="error-banner">{error}</div>}
      {doc ? (
        <MarkdownView text={doc.content} />
      ) : (
        !loading && <p className="empty-hint">{emptyHint}</p>
      )}
    </div>
  )
}
