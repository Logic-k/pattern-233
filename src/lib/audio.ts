/**
 * Audio layer for sessions: system TTS (speechSynthesis), optional OpenAI TTS,
 * MediaRecorder capture, and provider STT pronunciation feedback.
 *
 * Pure helpers (normalize/grade/lang) are unit-tested; browser/Electron APIs are
 * thin wrappers that degrade gracefully when unavailable.
 */

/** Map free-text language names (onboarding) to a BCP-47 tag for TTS. */
const LANGUAGE_TAGS: Record<string, string> = {
  영어: "en-US",
  영: "en-US",
  english: "en-US",
  en: "en-US",
  일본어: "ja-JP",
  일본: "ja-JP",
  japanese: "ja-JP",
  ja: "ja-JP",
  중국어: "zh-CN",
  중국: "zh-CN",
  chinese: "zh-CN",
  mandarin: "zh-CN",
  스페인어: "es-ES",
  spanish: "es-ES",
  es: "es-ES",
  프랑스어: "fr-FR",
  french: "fr-FR",
  fr: "fr-FR",
  독일어: "de-DE",
  german: "de-DE",
  de: "de-DE",
  한국어: "ko-KR",
  한국: "ko-KR",
  korean: "ko-KR",
  ko: "ko-KR",
  이탈리아어: "it-IT",
  italian: "it-IT",
  포르투갈어: "pt-BR",
  portuguese: "pt-BR",
  러시아어: "ru-RU",
  russian: "ru-RU",
  베트남어: "vi-VN",
  vietnamese: "vi-VN",
  태국어: "th-TH",
  thai: "th-TH",
}

export function guessBcp47(languageName: string): string {
  const raw = languageName.trim()
  const key = raw.toLowerCase()
  if (LANGUAGE_TAGS[key]) return LANGUAGE_TAGS[key]
  if (LANGUAGE_TAGS[raw]) return LANGUAGE_TAGS[raw]
  // Full BCP-47 like en-GB
  if (/^[a-z]{2}-[A-Za-z]{2}$/i.test(raw)) return raw
  return "en-US"
}

export function normalizeSpeechText(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
}

/** Score dictation/transcript against expected text on a 1–5 scale. */
export function gradeDictation(expected: string, attempt: string): number {
  const exp = normalizeSpeechText(expected)
  const got = normalizeSpeechText(attempt)
  if (!got) return 1
  if (got === exp) return 5
  if (exp.includes(got) || got.includes(exp)) {
    const ratio = Math.min(got.length, exp.length) / Math.max(got.length, exp.length)
    return Math.max(3, Math.min(5, Math.round(ratio * 5)))
  }
  const expTokens = exp.split(" ").filter(Boolean)
  const gotTokens = got.split(" ").filter(Boolean)
  if (expTokens.length === 0) return 3
  const expSet = new Set(expTokens)
  const hits = gotTokens.filter((t) => expSet.has(t)).length
  const ratio = hits / expTokens.length
  return Math.max(1, Math.min(5, Math.round(ratio * 5) || 1))
}

export function hasSpeechSynthesis(): boolean {
  return typeof window !== "undefined" && typeof window.speechSynthesis !== "undefined"
}

export function listVoices(): SpeechSynthesisVoice[] {
  if (!hasSpeechSynthesis()) return []
  return window.speechSynthesis.getVoices()
}

/** Prefer an exact lang match, then prefix match (en-*), then any voice. */
export function pickVoice(
  lang: string,
  voices: SpeechSynthesisVoice[] = listVoices(),
): SpeechSynthesisVoice | null {
  if (voices.length === 0) return null
  const exact = voices.find((v) => v.lang.toLowerCase() === lang.toLowerCase())
  if (exact) return exact
  const prefix = lang.split("-")[0]?.toLowerCase() ?? ""
  const partial = voices.find((v) => v.lang.toLowerCase().startsWith(prefix))
  if (partial) return partial
  return voices[0] ?? null
}

export function cancelSpeech(): void {
  if (hasSpeechSynthesis()) window.speechSynthesis.cancel()
}

export interface SpeakOptions {
  lang?: string
  rate?: number
  /** When set, use this voice URI instead of auto-picking. */
  voiceURI?: string
}

/**
 * Speak via Chromium/OS speechSynthesis. Resolves when utterance ends.
 * Rejects only if speechSynthesis is missing; voice-not-found still attempts default.
 */
export function speak(text: string, options: SpeakOptions = {}): Promise<void> {
  if (!hasSpeechSynthesis()) {
    return Promise.reject(new Error("이 환경에서는 시스템 TTS를 사용할 수 없습니다."))
  }
  cancelSpeech()
  const utterance = new SpeechSynthesisUtterance(text)
  const lang = options.lang ?? "en-US"
  utterance.lang = lang
  utterance.rate = Math.min(1.2, Math.max(0.7, options.rate ?? 1))
  const voices = listVoices()
  if (options.voiceURI) {
    const match = voices.find((v) => v.voiceURI === options.voiceURI)
    if (match) utterance.voice = match
  } else {
    const voice = pickVoice(lang, voices)
    if (voice) utterance.voice = voice
  }
  return new Promise((resolve, reject) => {
    utterance.onend = () => resolve()
    utterance.onerror = (event) => {
      // "interrupted" is expected when cancelSpeech runs for a new sentence.
      if (event.error === "interrupted" || event.error === "canceled") {
        resolve()
        return
      }
      reject(new Error(`TTS 오류: ${event.error}`))
    }
    window.speechSynthesis.speak(utterance)
  })
}

/** Warn when no OS voice matches the target language (Windows SAPI gap). */
export function missingVoiceHint(lang: string, voices?: SpeechSynthesisVoice[]): string | null {
  // When callers pass an explicit list (tests), skip the environment check.
  if (voices === undefined && !hasSpeechSynthesis()) {
    return "시스템 음성 합성을 사용할 수 없습니다. 브라우저/Electron 환경을 확인하세요."
  }
  const list = voices ?? listVoices()
  if (list.length === 0) {
    return "설치된 음성이 없습니다. Windows 설정 > 시간 및 언어 > 음성에서 언어 팩을 추가하세요."
  }
  const prefix = lang.split("-")[0]?.toLowerCase() ?? ""
  const has = list.some((v) => v.lang.toLowerCase().startsWith(prefix))
  if (!has) {
    return `${lang} 음성이 설치되어 있지 않을 수 있습니다. Windows 언어 팩/음성 팩을 설치하면 품질이 좋아집니다.`
  }
  return null
}

export interface RecordingHandle {
  stop: () => Promise<Blob>
  cancel: () => void
}

/**
 * Start microphone capture with MediaRecorder (webm/opus when available).
 */
export async function startRecording(): Promise<RecordingHandle> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    throw new Error("이 환경에서는 마이크 녹음을 사용할 수 없습니다.")
  }
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
    ? "audio/webm;codecs=opus"
    : MediaRecorder.isTypeSupported("audio/webm")
      ? "audio/webm"
      : ""
  const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream)
  const chunks: BlobPart[] = []
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) chunks.push(event.data)
  }
  recorder.start()

  const stopTracks = () => {
    for (const track of stream.getTracks()) track.stop()
  }

  return {
    stop: () =>
      new Promise<Blob>((resolve, reject) => {
        recorder.onstop = () => {
          stopTracks()
          resolve(new Blob(chunks, { type: recorder.mimeType || "audio/webm" }))
        }
        recorder.onerror = () => {
          stopTracks()
          reject(new Error("녹음 중 오류가 발생했습니다."))
        }
        if (recorder.state !== "inactive") recorder.stop()
        else {
          stopTracks()
          resolve(new Blob(chunks, { type: recorder.mimeType || "audio/webm" }))
        }
      }),
    cancel: () => {
      try {
        if (recorder.state !== "inactive") recorder.stop()
      } catch {
        // ignore
      }
      stopTracks()
    },
  }
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer()
  const bytes = new Uint8Array(buffer)
  let binary = ""
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

export interface PronunciationResult {
  score: number
  transcript: string
  tip?: string
  source: "stt" | "self"
}

/**
 * Transcribe via Electron IPC (OpenAI) when available; otherwise throw so UI can
 * fall back to self-rating.
 */
export async function transcribeWithProvider(options: {
  apiKey: string
  audioBase64: string
  mimeType: string
  language?: string
  model?: string
}): Promise<string> {
  if (!window.api?.stt?.transcribe) {
    throw new Error("STT API를 사용할 수 없습니다. Electron 앱에서 OpenAI 키로 이용하세요.")
  }
  return window.api.stt.transcribe({
    apiKey: options.apiKey,
    audioBase64: options.audioBase64,
    mimeType: options.mimeType,
    language: options.language,
    model: options.model,
  })
}

export async function evaluatePronunciation(options: {
  expected: string
  apiKey: string
  audioBlob: Blob
  language?: string
}): Promise<PronunciationResult> {
  const audioBase64 = await blobToBase64(options.audioBlob)
  const sttArgs: {
    apiKey: string
    audioBase64: string
    mimeType: string
    language?: string
  } = {
    apiKey: options.apiKey,
    audioBase64,
    mimeType: options.audioBlob.type || "audio/webm",
  }
  if (options.language) sttArgs.language = options.language
  const transcript = await transcribeWithProvider(sttArgs)
  const score = gradeDictation(options.expected, transcript)
  let tip: string
  if (score >= 5) tip = "거의 완벽하게 인식되었습니다."
  else if (score >= 4) tip = "잘 하셨습니다. 비슷한 발음 차이를 한 번 더 확인해 보세요."
  else if (score >= 3) tip = "핵심 단어는 들렸습니다. 문장 전체를 천천히 다시 말해 보세요."
  else tip = "인식이 많이 달랐습니다. TTS를 듣고 리듬에 맞춰 따라 말해 보세요."
  return { score, transcript, tip, source: "stt" }
}

/** Play OpenAI (or cached) TTS returned as base64 mp3. */
export async function speakOpenAI(options: {
  apiKey: string
  text: string
  model?: string
  voice?: string
}): Promise<void> {
  if (!window.api?.tts?.synthesize) {
    throw new Error("프로바이더 TTS를 사용할 수 없습니다.")
  }
  const result = await window.api.tts.synthesize({
    apiKey: options.apiKey,
    text: options.text,
    model: options.model,
    voice: options.voice,
  })
  const url = `data:${result.mimeType};base64,${result.base64}`
  await playAudioUrl(url)
}

export function playAudioUrl(url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const audio = new Audio(url)
    audio.onended = () => resolve()
    audio.onerror = () => reject(new Error("오디오 재생에 실패했습니다."))
    void audio.play().catch(reject)
  })
}

export type TtsProvider = "system" | "openai"

/**
 * Unified speak entry: system speechSynthesis or OpenAI TTS with cache (via IPC).
 */
export async function speakText(
  text: string,
  options: {
    provider: TtsProvider
    lang: string
    rate?: number
    openaiApiKey?: string
  },
): Promise<void> {
  if (options.provider === "openai" && options.openaiApiKey) {
    try {
      await speakOpenAI({ apiKey: options.openaiApiKey, text })
      return
    } catch {
      // Fall through to system TTS.
    }
  }
  const speakOpts: SpeakOptions = { lang: options.lang }
  if (options.rate !== undefined) speakOpts.rate = options.rate
  await speak(text, speakOpts)
}
