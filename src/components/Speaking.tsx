import { type FormEvent, useEffect, useRef, useState } from "react"
import type { AppData } from "../types"
import { MarkdownView } from "./MarkdownView"

export function Speaking({
  data,
  sendSpeakingMessage,
  clearSpeakingChat,
}: {
  data: AppData
  sendSpeakingMessage: (message: string) => Promise<void>
  clearSpeakingChat: () => void
}) {
  const [draft, setDraft] = useState("")
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const bottomRef = useRef<HTMLDivElement | null>(null)

  const chatLen = data.speakingChat.length
  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll when messages or typing state change
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" })
  }, [chatLen, sending])

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!draft.trim() || sending) return
    setSending(true)
    setError(null)
    const message = draft.trim()
    setDraft("")
    try {
      await sendSpeakingMessage(message)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="screen">
      <h1>말하기 & 발음 코치</h1>
      <p className="subtitle">
        롤플레이·발음 교정을 짧게 완결된 답으로 받습니다. {data.profile?.targetLanguage}로 말해보고
        피드백을 이어가세요.
      </p>

      <div className="generated-panel-actions">
        {data.speakingChat.length > 0 && (
          <button type="button" className="ghost-btn tight" onClick={clearSpeakingChat}>
            대화 초기화
          </button>
        )}
      </div>

      <div className="chat-window">
        {data.speakingChat.length === 0 && (
          <p className="empty-hint">
            예: &quot;카페에서 주문하는 상황을 롤플레이로 연습하고 싶어요&quot; 라고 시작해 보세요.
          </p>
        )}
        {data.speakingChat.map((msg, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: createdAt can collide within the same ms
          <div key={`${msg.createdAt}-${index}`} className={`chat-bubble ${msg.role}`}>
            <MarkdownView text={msg.content} />
          </div>
        ))}
        {sending && <div className="chat-bubble assistant">코치가 답변을 작성 중...</div>}
        <div ref={bottomRef} />
      </div>

      {error && <div className="error-banner">{error}</div>}

      <form className="chat-input" onSubmit={handleSubmit}>
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="목표 언어 또는 한국어로 자유롭게 말해보세요..."
          disabled={sending}
        />
        <button type="submit" disabled={sending || !draft.trim()}>
          {sending ? "전송 중..." : "전송"}
        </button>
      </form>
    </div>
  )
}
