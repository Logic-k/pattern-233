declare module "*.css"

interface LlmCompleteArgs {
  provider: "anthropic" | "openai" | "gemini"
  apiKey: string
  model?: string | undefined
  system?: string | undefined
  messages: { role: "user" | "assistant"; content: string }[]
  maxTokens?: number | undefined
}

interface SttTranscribeArgs {
  apiKey: string
  audioBase64: string
  mimeType: string
  language?: string | undefined
  model?: string | undefined
}

interface TtsSynthesizeArgs {
  apiKey: string
  text: string
  model?: string | undefined
  voice?: string | undefined
}

interface TtsSynthesizeResult {
  base64: string
  mimeType: string
  cached: boolean
}

interface Window {
  /** Safari/legacy-Chromium prefixed AudioContext, used by lib/sfx.ts. */
  webkitAudioContext?: typeof AudioContext
  api?: {
    store: {
      getAll: () => Promise<Record<string, unknown>>
      set: (key: string, value: unknown) => Promise<boolean>
      backup: () => Promise<boolean>
    }
    llm: {
      complete: (args: LlmCompleteArgs) => Promise<string>
    }
    stt?: {
      transcribe: (args: SttTranscribeArgs) => Promise<string>
    }
    tts?: {
      synthesize: (args: TtsSynthesizeArgs) => Promise<TtsSynthesizeResult>
    }
  }
}
