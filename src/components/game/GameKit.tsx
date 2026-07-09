import { type ReactNode, useEffect, useMemo, useState } from "react"
import {
  cancelSpeech,
  guessBcp47,
  listVoices,
  missingVoiceHint,
  speakText,
  type TtsProvider,
} from "../../lib/audio"
import { playCorrect, playWrong } from "../../lib/sfx"
import type { AudioSettings } from "../../types"

/**
 * Shared building blocks for the game-style session player: TTS hook with
 * auto-play, speaker buttons, the bottom feedback sheet, and the session
 * header (progress + XP + combo). Visual style lives in styles.css under
 * the `game-` class namespace.
 */

export interface TtsHandle {
  lang: string
  playing: boolean
  voiceHint: string | null
  play: (text: string, rate?: number) => Promise<void>
  stop: () => void
}

export function useTts(targetLanguage: string, audio: AudioSettings, openaiKey: string): TtsHandle {
  const lang = useMemo(() => guessBcp47(targetLanguage), [targetLanguage])
  const [playing, setPlaying] = useState(false)
  const [voiceHint, setVoiceHint] = useState<string | null>(null)

  useEffect(() => {
    const refresh = () => setVoiceHint(missingVoiceHint(lang, listVoices()))
    refresh()
    if (typeof window !== "undefined" && window.speechSynthesis) {
      window.speechSynthesis.onvoiceschanged = refresh
    }
    return () => {
      cancelSpeech()
      if (typeof window !== "undefined" && window.speechSynthesis) {
        window.speechSynthesis.onvoiceschanged = null
      }
    }
  }, [lang])

  async function play(text: string, rate = 1) {
    if (!text.trim()) return
    setPlaying(true)
    try {
      await speakText(text, {
        provider: audio.ttsProvider as TtsProvider,
        lang,
        rate,
        openaiApiKey: openaiKey,
      })
    } catch {
      // TTS is a comfort feature inside exercises — swallow errors rather than
      // interrupting the learning flow; Settings surfaces configuration issues.
    } finally {
      setPlaying(false)
    }
  }

  function stop() {
    cancelSpeech()
    setPlaying(false)
  }

  return { lang, playing, voiceHint, play, stop }
}

/** Fire-and-forget auto-pronunciation when an exercise mounts. */
export function useAutoSpeak(tts: TtsHandle, text: string | null, enabled: boolean) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: replay only when the sentence changes
  useEffect(() => {
    if (!enabled || !text) return
    const timer = window.setTimeout(() => void tts.play(text), 350)
    return () => window.clearTimeout(timer)
  }, [text, enabled])
}

export function SpeakerButton({
  tts,
  text,
  size = "large",
  slow = false,
}: {
  tts: TtsHandle
  text: string
  size?: "large" | "small"
  slow?: boolean
}) {
  return (
    <button
      type="button"
      className={size === "large" ? "game-speaker" : "game-speaker small"}
      onClick={() => void tts.play(text, slow ? 0.7 : 1)}
      disabled={tts.playing}
      aria-label={slow ? "천천히 듣기" : "듣기"}
    >
      {slow ? "🐢" : "🔊"}
    </button>
  )
}

export function GameHeader({
  progress,
  xp,
  combo,
  label,
}: {
  progress: number
  xp: number
  combo: number
  label: string
}) {
  return (
    <div className="game-header">
      <div className="game-progress-track">
        <div className="game-progress-fill" style={{ width: `${Math.round(progress * 100)}%` }} />
      </div>
      <div className="game-header-meta">
        <span className="game-step-label">{label}</span>
        <span className="game-xp">⚡ {xp} XP</span>
        {combo >= 2 && <span className="game-combo">🔥 {combo}</span>}
      </div>
    </div>
  )
}

export function FeedbackSheet({
  status,
  title,
  detail,
  actionLabel = "계속하기",
  onAction,
  children,
}: {
  status: "correct" | "wrong"
  title: string
  detail?: string | undefined
  actionLabel?: string
  onAction: () => void
  children?: ReactNode
}) {
  useEffect(() => {
    if (status === "correct") playCorrect()
    else playWrong()
  }, [status])

  return (
    <div className={`game-feedback ${status}`}>
      <div className="game-feedback-inner">
        <p className="game-feedback-title">
          {status === "correct" ? "🎉 " : "💡 "}
          {title}
        </p>
        {detail && <p className="game-feedback-detail">{detail}</p>}
        {children}
        <button
          type="button"
          className={`game-btn ${status === "correct" ? "primary" : "wrong"}`}
          onClick={onAction}
        >
          {actionLabel}
        </button>
      </div>
    </div>
  )
}

/** Random encouragement so the feedback doesn't feel robotic. */
const PRAISE = ["정답이에요!", "완벽해요!", "훌륭해요!", "그거예요!", "멋져요!"]
const CONSOLE_MSG = ["괜찮아요, 정답은 이거예요", "아깝네요! 정답 확인", "다음엔 맞힐 수 있어요"]

export function praiseText(): string {
  return PRAISE[Math.floor(Math.random() * PRAISE.length)] ?? "정답이에요!"
}

export function consoleText(): string {
  return CONSOLE_MSG[Math.floor(Math.random() * CONSOLE_MSG.length)] ?? "정답 확인"
}
